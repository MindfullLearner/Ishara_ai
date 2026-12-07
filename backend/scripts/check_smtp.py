"""Check that the SMTP settings in backend/.env can sign in (no email is sent).

Run from the backend folder:  python scripts/check_smtp.py
Never prints any value from .env, only setting names.
"""
import os
import smtplib
import socket
import ssl
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
os.chdir(BACKEND_DIR)

from dotenv import load_dotenv  # noqa: E402

load_dotenv()

names = ["SMTP_EMAIL", "SMTP_APP_PASSWORD", "SMTP_SERVER", "SMTP_PORT", "FRONTEND_URL"]
for name in names:
    print(f"{name}: {'set' if os.getenv(name) else 'MISSING'}")

email = os.getenv("SMTP_EMAIL")
password = (os.getenv("SMTP_APP_PASSWORD") or "").replace(" ", "")
server_name = os.getenv("SMTP_SERVER", "smtp.gmail.com")
try:
    port = int(os.getenv("SMTP_PORT", "587"))
except ValueError:
    print("RESULT: FAILED - SMTP_PORT is not a number. Check SMTP_PORT.")
    sys.exit(1)

if not email or not password:
    print("RESULT: FAILED - check SMTP_EMAIL and SMTP_APP_PASSWORD.")
    sys.exit(1)

try:
    if port == 465:
        server = smtplib.SMTP_SSL(server_name, port, timeout=20, context=ssl.create_default_context())
    else:
        server = smtplib.SMTP(server_name, port, timeout=20)
    with server:
        if port != 465:
            server.starttls(context=ssl.create_default_context())
        server.login(email, password)
    print("RESULT: OK - signed in to the SMTP server (no email sent).")
except smtplib.SMTPAuthenticationError:
    print("RESULT: FAILED - login rejected. Check SMTP_EMAIL and SMTP_APP_PASSWORD (Gmail needs a 16-character App Password).")
except (socket.gaierror, ConnectionRefusedError, smtplib.SMTPConnectError):
    print("RESULT: FAILED - could not reach the server. Check SMTP_SERVER and SMTP_PORT.")
except (TimeoutError, socket.timeout):
    print("RESULT: FAILED - server did not respond. Check SMTP_SERVER and SMTP_PORT.")
except ssl.SSLError:
    print("RESULT: FAILED - secure connection failed. Check SMTP_PORT (587 for STARTTLS, 465 for SSL).")
except Exception as error:
    print(f"RESULT: FAILED - {type(error).__name__}. Check SMTP_SERVER, SMTP_PORT and SMTP_EMAIL.")
