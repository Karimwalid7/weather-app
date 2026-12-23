package main

import (
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"
	"unicode/utf8"
	"weatherapp.com/auth/authdb"

	"github.com/dgrijalva/jwt-go"
	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

type Token struct {
	Role        string `json:"role"`
	Email       string `json:"email"`
	TokenString string `json:"token"`
}

// cfg is populated once at startup from env vars or *_FILE secret files.
var cfg Config

// db is a shared connection pool.
var db *sql.DB

// dummyHash is compared against when a user does not exist, so that both
// failure cases take about the same time.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("dummy-password"), bcrypt.DefaultCost)

func main() {
	var err error
	cfg, err = loadConfig()
	if err != nil {
		log.Fatal(err)
	}

	db, err = authdb.Connect(cfg.DBUser, cfg.DBPassword, cfg.DBHost, cfg.DBPort, cfg.DBName)
	if err != nil {
		log.Fatal(err)
	}
	if err := db.Ping(); err != nil {
		log.Fatalf("cannot reach MySQL at %s:%s: %v", cfg.DBHost, cfg.DBPort, err)
	}
	// authdb.CreateDB(db, cfg.DBName) // database is created via MYSQL_DATABASE
	if err := authdb.CreateTables(db); err != nil {
		log.Fatalf("cannot create tables: %v", err)
	}

	router := gin.Default()
	corsConfig := cors.DefaultConfig()
	corsConfig.AllowOrigins = []string{"*"}
	corsConfig.AllowCredentials = true
	corsConfig.AddAllowMethods("OPTIONS")
	router.Use(cors.New(corsConfig))
	router.GET("/", health)
	router.POST("/users/:id", loginUser)
	router.POST("/users", createUser)
	if err := router.Run(":" + cfg.AuthPort); err != nil {
		log.Fatal(err)
	}
}

type UserCreds struct {
	Username string `json:"user_name"`
	Password string `json:"user_password"`
}

func health(c *gin.Context) {
	if err := db.Ping(); err != nil {
		log.Println("health check:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not connect to the database"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": "The auth is running"})
}

func loginUser(c *gin.Context) {
	var uc UserCreds
	if err := c.ShouldBindJSON(&uc); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Incorrect or invalid JSON"})
		return
	}

	u, err := authdb.GetUserByName(db, uc.Username)
	found := err == nil
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		log.Println("login:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal server error"})
		return
	}
	hash := dummyHash
	if found {
		hash = []byte(u.Password)
	}
	if bcrypt.CompareHashAndPassword(hash, []byte(uc.Password)) != nil || !found {
		c.JSON(http.StatusForbidden, gin.H{"error": "Bad credentials"})
		return
	}

	token, err := GenerateJWT(u.Name)
	if err != nil {
		fmt.Println("Error while generating the token:", err.Error())
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not generate token"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"JWT": token})
}

func createUser(c *gin.Context) {
	var uc UserCreds
	if err := c.ShouldBindJSON(&uc); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Incorrect or invalid JSON"})
		return
	}
	// bcrypt only accepts up to 72 bytes.
	if uc.Username == "" || utf8.RuneCountInString(uc.Username) > 50 || uc.Password == "" || len(uc.Password) > 72 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid username or password length"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(uc.Password), bcrypt.DefaultCost)
	if err != nil {
		log.Println("hash password:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal server error"})
		return
	}

	err = authdb.CreateUser(db, uc.Username, string(hash))
	switch {
	case errors.Is(err, authdb.ErrUserExists):
		c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "User already exists"})
	case err != nil:
		log.Println("create user:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Error while adding the user. Please check the logs"})
	default:
		c.JSON(http.StatusOK, gin.H{"success": "User added successfully"})
	}
}

func GenerateJWT(userName string) (string, error) {
	var mySigningKey = []byte(cfg.SecretKey)
	token := jwt.New(jwt.SigningMethodHS256)
	claims := token.Claims.(jwt.MapClaims)

	claims["authorized"] = true
	claims["username"] = userName
	claims["exp"] = time.Now().Add(time.Minute * 30).Unix()

	tokenString, err := token.SignedString(mySigningKey)

	if err != nil {
		return "", err
	}
	return tokenString, nil
}
