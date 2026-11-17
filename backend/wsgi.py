"""WSGI entry point:  flask --app wsgi run   |   gunicorn -w 1 --threads 8 -b 0.0.0.0:5000 wsgi:app"""
import os

from app import create_app

app = create_app()

if __name__ == "__main__":
    # Debug only when explicitly requested, and bound to localhost (never expose the Werkzeug debugger)
    app.run(host="127.0.0.1", port=5000, debug=os.getenv("FLASK_DEBUG") == "1")
