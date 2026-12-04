@echo off
REM Creates a self-signed certificate for https://localhost (testing only).
cd /d "%~dp0"
keytool -genkeypair -alias cshighlite -keyalg RSA -keysize 2048 -storetype PKCS12 -keystore keystore.p12 -validity 365 -dname "CN=localhost" -ext "SAN=dns:localhost,ip:127.0.0.1" -storepass changeit
echo Created backend\keystore.p12
