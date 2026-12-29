@echo off
cd /d "%~dp0"
set TURBO_TELEMETRY_DISABLED=1
rem Instala la primera vez y actualiza los paquetes en cada arranque
if not exist node_modules\.modules.yaml (
  call instalar.bat || exit /b 1
) else (
  call pnpm install || (pause & exit /b 1)
)
call pnpm --filter @cf/shared build || (pause & exit /b 1)
start "API ControlFinanzas" cmd /k "pnpm --filter @cf/api dev > api.log 2>&1"
start "Web ControlFinanzas" cmd /k "pnpm --filter @cf/web dev > web.log 2>&1"
echo Abra http://localhost:3000
