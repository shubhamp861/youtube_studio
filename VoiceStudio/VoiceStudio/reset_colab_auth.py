import keyring, os

service = "google-colab-cli"
username = "oauth_token"

try:
    pwd = keyring.get_password(service, username)
    print("Found stored token in Windows Keyring:", bool(pwd))
    if pwd:
        keyring.delete_password(service, username)
        print("Successfully deleted token from Windows Keyring!")
    else:
        print("No token found under service:", service)
except Exception as e:
    print("Keyring error:", e)

# Also remove any legacy token file if it exists
legacy_token = os.path.expanduser("~/.config/colab-cli/token.json")
if os.path.exists(legacy_token):
    os.remove(legacy_token)
    print("Removed legacy token.json")

# Clean sessions.json
sessions_file = os.path.expanduser("~/.config/colab-cli/sessions.json")
if os.path.exists(sessions_file):
    with open(sessions_file, "w", encoding="utf-8") as f:
        f.write("{}")
    print("Reset sessions.json")

print("\nColab CLI authentication has been fully reset. Ready to log in with 2nd account.")
