package main

import (
	"fmt"
	"os"
	"strings"
)

// Config holds every setting the auth service needs. Nothing is tied to a
// particular runtime: values can arrive as plain environment variables or as
// file-backed secrets (Docker Compose secrets, Kubernetes Secret volumes).
type Config struct {
	DBHost     string
	DBUser     string
	DBPassword string
	DBName     string
	DBPort     string
	SecretKey  string
	AuthPort   string
}

// lookup tries each name in order. For every name it checks <NAME>_FILE first
// (Docker/Kubernetes secret convention), then <NAME> as a plain env var.
// The first non-empty value wins; error messages never include the value.
func lookup(names ...string) (string, bool, error) {
	for _, name := range names {
		if path := os.Getenv(name + "_FILE"); path != "" {
			data, err := os.ReadFile(path)
			if err != nil {
				return "", false, fmt.Errorf("cannot read %s_FILE (%q): %w", name, path, err)
			}
			value := strings.TrimSpace(string(data))
			if value != "" {
				return value, true, nil
			}
		}
		if value, ok := os.LookupEnv(name); ok && strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value), true, nil
		}
	}
	return "", false, nil
}

func required(names ...string) (string, error) {
	value, ok, err := lookup(names...)
	if err != nil {
		return "", err
	}
	if !ok {
		return "", fmt.Errorf("missing required configuration: set one of %s (or %s_FILE)", strings.Join(names, ", "), names[0])
	}
	return value, nil
}

func optional(fallback string, names ...string) (string, error) {
	value, ok, err := lookup(names...)
	if err != nil {
		return "", err
	}
	if !ok {
		return fallback, nil
	}
	return value, nil
}

func loadConfig() (Config, error) {
	var c Config
	var err error

	if c.DBHost, err = required("DB_HOST", "MYSQL_HOST"); err != nil {
		return c, err
	}
	if c.DBUser, err = required("DB_USER", "MYSQL_USER"); err != nil {
		return c, err
	}
	if c.DBPassword, err = required("DB_PASSWORD", "MYSQL_PASSWORD"); err != nil {
		return c, err
	}
	if c.DBName, err = required("DB_NAME", "MYSQL_DATABASE"); err != nil {
		return c, err
	}
	if c.DBPort, err = optional("3306", "DB_PORT", "MYSQL_PORT"); err != nil {
		return c, err
	}
	// The JWT signing key must never have a compiled-in fallback; both the auth
	// service and the UI have to receive the same key from the environment.
	if c.SecretKey, err = required("SECRET_KEY"); err != nil {
		return c, err
	}
	if c.AuthPort, err = optional("8060", "AUTH_PORT"); err != nil {
		return c, err
	}
	return c, nil
}
