@echo off
rem Deja que los celulares de tu misma red abran el control de CuervoStream (puerto 8765).
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0'" & exit /b)
netsh advfirewall firewall delete rule name=all dir=in program="%~dp0data\obs-plugins\cuervostream\envivo.exe" >nul
netsh advfirewall firewall delete rule name="CuervoStream celular" >nul
netsh advfirewall firewall add rule name="CuervoStream celular" dir=in action=allow protocol=TCP localport=8765 profile=any remoteip=localsubnet
echo.
echo Listo. Ya podes entrar desde el celular (mismo wifi).
pause
