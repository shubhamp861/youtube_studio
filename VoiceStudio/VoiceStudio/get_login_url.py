import json, os, sys
from google_auth_oauthlib.flow import InstalledAppFlow
from importlib import resources

PUBLIC_SCOPES = [
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/cloud-platform",
    "https://www.googleapis.com/auth/colaboratory",
    "https://www.googleapis.com/auth/drive.file",
]
REMOTE_REDIRECT_URI = "https://sdk.cloud.google.com/applicationdefaultauthcode.html"

config_path = os.path.expanduser(r"~\.colab-cli-oauth.json")
client_config = None
if os.path.exists(config_path):
    with open(config_path, "r") as f:
        client_config = json.load(f)
else:
    try:
        config_resource = resources.files("colab_cli").joinpath("oauth_config.json")
        if config_resource.is_file():
            client_config = json.loads(config_resource.read_text())
    except Exception as e:
        print("Config load error:", e)

if client_config:
    flow = InstalledAppFlow.from_client_config(client_config, PUBLIC_SCOPES)
    flow.redirect_uri = REMOTE_REDIRECT_URI
    auth_url, _ = flow.authorization_url(prompt="consent", token_usage="remote")
    print("AUTH_URL_START")
    print(auth_url)
    print("AUTH_URL_END")
else:
    print("Could not load OAuth config.")
