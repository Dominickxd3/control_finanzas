@echo off
cd /d "%~dp0"
echo Cierre antes las ventanas "API ControlFinanzas" y "Web ControlFinanzas".
pause

node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=22)?0:1)"
if errorlevel 1 (
  echo Se necesita Node.js 22.22 o superior. Version actual:
  node -v
  pause
  exit /b 1
)

rem Guarda la version anterior en _respaldo\anterior
if not exist _respaldo\anterior mkdir _respaldo\anterior
tasklist /FI "IMAGENAME eq node.exe" | find /I "node.exe" >nul || goto :mover
echo.
echo Hay programas de Node.js abiertos que bloquean la carpeta.
echo Se cerraran TODOS los programas de Node.js de este equipo.
choice /C SN /M "Desea cerrarlos ahora"
if errorlevel 2 goto :mover
taskkill /F /T /IM node.exe >nul
timeout /t 3 /nobreak >nul
:mover
rem Las carpetas antiguas no estorban: si no se pueden mover, se continua.
for %%D in (src backend .next) do if exist %%D move %%D _respaldo\anterior\ >nul 2>&1
if exist node_modules if not exist node_modules\.modules.yaml move node_modules _respaldo\anterior\ >nul || goto :bloqueado

call npm install -g pnpm@12.31.0 || goto :error
call pnpm install || goto :error
call pnpm --filter @cf/shared build || goto :error
echo.
echo Instalacion correcta. Ahora abra iniciar-local.bat
pause
exit /b 0

:bloqueado
echo No se pudo mover node_modules. Reinicie el equipo y ejecute instalar.bat de nuevo.
pause
exit /b 1

:error
echo La instalacion fallo. Envie una captura de esta ventana.
pause
exit /b 1
