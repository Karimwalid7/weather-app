package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/dgrijalva/jwt-go"
	"github.com/gin-gonic/gin"
)

func setEnv(t *testing.T, env map[string]string) {
	t.Helper()
	for _, k := range []string{
		"DB_HOST", "MYSQL_HOST", "DB_USER", "MYSQL_USER", "DB_PASSWORD", "MYSQL_PASSWORD",
		"DB_NAME", "MYSQL_DATABASE", "DB_PORT", "MYSQL_PORT", "SECRET_KEY", "AUTH_PORT",
		"DB_PASSWORD_FILE", "MYSQL_PASSWORD_FILE", "SECRET_KEY_FILE",
	} {
		t.Setenv(k, "")
	}
	for k, v := range env {
		t.Setenv(k, v)
	}
}

func TestLoadConfigDefaults(t *testing.T) {
	setEnv(t, map[string]string{
		"DB_HOST": "db", "MYSQL_USER": "u", "MYSQL_PASSWORD": "p",
		"MYSQL_DATABASE": "weatherapp", "SECRET_KEY": "k",
	})
	c, err := loadConfig()
	if err != nil {
		t.Fatal(err)
	}
	if c.DBPort != "3306" || c.AuthPort != "8060" || c.DBHost != "db" {
		t.Fatalf("unexpected config: %+v", c)
	}
}

func TestLoadConfigReadsSecretFile(t *testing.T) {
	f := t.TempDir() + "/pw"
	if err := os.WriteFile(f, []byte("from-file\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	setEnv(t, map[string]string{
		"DB_HOST": "db", "MYSQL_USER": "u", "MYSQL_PASSWORD_FILE": f,
		"MYSQL_DATABASE": "weatherapp", "SECRET_KEY": "k",
	})
	c, err := loadConfig()
	if err != nil {
		t.Fatal(err)
	}
	if c.DBPassword != "from-file" {
		t.Fatalf("password = %q", c.DBPassword)
	}
}

func TestLoadConfigMissingSecretKey(t *testing.T) {
	setEnv(t, map[string]string{
		"DB_HOST": "db", "MYSQL_USER": "u", "MYSQL_PASSWORD": "p", "MYSQL_DATABASE": "d",
	})
	if _, err := loadConfig(); err == nil {
		t.Fatal("expected an error when SECRET_KEY is missing")
	}
}

func TestGenerateJWT(t *testing.T) {
	cfg = Config{SecretKey: "unit-test-key"}
	s, err := GenerateJWT("karim")
	if err != nil {
		t.Fatal(err)
	}
	tok, err := jwt.Parse(s, func(*jwt.Token) (interface{}, error) { return []byte("unit-test-key"), nil })
	if err != nil || !tok.Valid {
		t.Fatalf("token invalid: %v", err)
	}
	if tok.Claims.(jwt.MapClaims)["username"] != "karim" {
		t.Fatal("username claim missing")
	}
}

func post(handler gin.HandlerFunc, body string) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
	c.Request.Header.Set("Content-Type", "application/json")
	handler(c)
	return w
}

// These cases are rejected before the database is touched, so no DB is needed.
func TestCreateUserValidation(t *testing.T) {
	cases := map[string]string{
		"bad json":       `not json`,
		"empty username": `{"user_name":"","user_password":"x"}`,
		"empty password": `{"user_name":"a","user_password":""}`,
		"long password":  `{"user_name":"a","user_password":"` + strings.Repeat("x", 73) + `"}`,
		"long username":  `{"user_name":"` + strings.Repeat("a", 51) + `","user_password":"x"}`,
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			if w := post(createUser, body); w.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400", w.Code)
			}
		})
	}
}

func TestLoginRejectsBadJSON(t *testing.T) {
	if w := post(loginUser, `nope`); w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", w.Code)
	}
}
