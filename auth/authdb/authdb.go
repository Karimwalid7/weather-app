package authdb

import (
	"database/sql"
	"errors"
	"net"

	"github.com/go-sql-driver/mysql"
)

var ErrUserExists = errors.New("user already exists")

type User struct {
	ID       int    `json:"user_id"`
	Name     string `json:"user_name"`
	Password string `json:"user_password"`
}

// Connect returns a connection pool. Call it once and share the result.
func Connect(dbUser, dbPassword, dbHost, dbPort, dbName string) (*sql.DB, error) {
	cfg := mysql.NewConfig()
	cfg.User = dbUser
	cfg.Passwd = dbPassword
	cfg.Net = "tcp"
	cfg.Addr = net.JoinHostPort(dbHost, dbPort)
	cfg.DBName = dbName
	return sql.Open("mysql", cfg.FormatDSN())
}

func CreateTables(db *sql.DB) error {
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS users (
		user_id       INT AUTO_INCREMENT PRIMARY KEY,
		user_name     VARCHAR(50) NOT NULL UNIQUE,
		password_hash CHAR(60) NOT NULL
	)`)
	return err
}

// GetUserByName returns sql.ErrNoRows if there is no such user.
func GetUserByName(db *sql.DB, name string) (User, error) {
	var u User
	err := db.QueryRow(
		"SELECT user_id, user_name, password_hash FROM users WHERE user_name = ?", name,
	).Scan(&u.ID, &u.Name, &u.Password)
	return u, err
}

// CreateUser stores a user. passwordHash must already be a bcrypt hash.
func CreateUser(db *sql.DB, name, passwordHash string) error {
	_, err := db.Exec(
		"INSERT INTO users (user_name, password_hash) VALUES (?, ?)", name, passwordHash,
	)
	var mysqlErr *mysql.MySQLError
	if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 { // duplicate key
		return ErrUserExists
	}
	return err
}
