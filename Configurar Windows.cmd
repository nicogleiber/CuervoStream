@echo off
rem Una sola vez: deja entrar a los celulares de tu red (puerto 8765).
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0'" & exit /b)
set "EXE=%~dp0data\obs-plugins\cuervostream\envivo.exe"
netsh advfirewall firewall delete rule name=all dir=in program="%EXE%" >nul
netsh advfirewall firewall delete rule name="CuervoStream celular" >nul
netsh advfirewall firewall add rule name="CuervoStream celular" dir=in action=allow protocol=TCP localport=8765 profile=any remoteip=localsubnet
netsh advfirewall firewall add rule name="CuervoStream celular" dir=in action=allow program="%EXE%" profile=any remoteip=localsubnet
echo Listo. Ya podes entrar desde el celular (mismo wifi).
echo.
pause
