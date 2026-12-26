@echo off
rem Una sola vez: deja entrar a los celulares de tu red (puerto 8765) e instala la camara virtual.
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0'" & exit /b)
set "EXE=%~dp0data\obs-plugins\cuervostream\envivo.exe"
netsh advfirewall firewall delete rule name=all dir=in program="%EXE%" >nul
netsh advfirewall firewall delete rule name="CuervoStream celular" >nul
netsh advfirewall firewall add rule name="CuervoStream celular" dir=in action=allow protocol=TCP localport=8765 profile=any remoteip=localsubnet
netsh advfirewall firewall add rule name="CuervoStream celular" dir=in action=allow program="%EXE%" profile=any remoteip=localsubnet
regsvr32.exe /i /s "%~dp0data\obs-plugins\win-dshow\obs-virtualcam-module32.dll"
regsvr32.exe /i /s "%~dp0data\obs-plugins\win-dshow\obs-virtualcam-module64.dll"
if errorlevel 1 (echo No se pudo instalar la camara virtual.) else (echo Camara virtual instalada.)
echo.
pause
