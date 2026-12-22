import os

import requests
from flask import Flask, jsonify
from flask_cors import CORS
from werkzeug.exceptions import HTTPException


def read_secret(name):
    """Read NAME_FILE if set, otherwise NAME."""
    path = os.getenv(f"{name}_FILE")
    if path:
        with open(path) as f:
            return f.read().strip()
    return os.getenv(name, "").strip()


# Configuration
API_KEY = read_secret("API_KEY")
WEATHER_API_URL = os.getenv("WEATHER_API_URL", "https://api.weatherapi.com/v1/current.json")
TIMEOUT = float(os.getenv("WEATHER_API_TIMEOUT", "10"))
PORT = int(os.getenv("PORT", "4000"))

app = Flask(__name__)
CORS(app)


@app.route("/")
def health():
    return jsonify(message="The weather service is running", status="healthy")


@app.errorhandler(Exception)
def handle_error(error):
    if isinstance(error, HTTPException):
        return error
    app.logger.exception("Unexpected server error")
    return jsonify(message="Internal server error"), 500


@app.route("/weather/<city>")
def get_weather(city):
    if not API_KEY:
        return jsonify(message="Weather API key is not configured"), 500

    try:
        response = requests.get(
            WEATHER_API_URL, params={"key": API_KEY, "q": city}, timeout=TIMEOUT
        )
        response.raise_for_status()
        return jsonify(response.json())
    except requests.exceptions.Timeout:
        return jsonify(message="Weather API request timed out"), 504
    except requests.exceptions.HTTPError:
        return jsonify(
            message="Weather API returned an error",
            status_code=response.status_code,
        ), 502
    except requests.exceptions.RequestException:
        return jsonify(message="Could not connect to Weather API"), 502


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=PORT)