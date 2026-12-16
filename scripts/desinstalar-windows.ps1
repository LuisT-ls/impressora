# Remove a impressora virtual de etiquetas do Windows: a tarefa que liga sozinha, as impressoras
# "Etiquetas-Virtual" e a porta delas. Pergunta antes de apagar o histórico de impressões.
#
# Uso: dois cliques em desinstalar-windows.cmd, ou no PowerShell:
#      powershell -ExecutionPolicy Bypass -File scripts\desinstalar-windows.ps1
param([switch]$Admin)

$ErrorActionPreference = 'Stop'
$NomeTarefa = 'Impressora Virtual'
$NomePorta = 'IMPRESSORA_VIRTUAL'

function Passo($texto) { Write-Host "==> $texto" -ForegroundColor Cyan }

if ($Admin) {
  try {
    Passo "Removendo a tarefa `"$NomeTarefa`""
    Stop-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $NomeTarefa -Confirm:$false -ErrorAction SilentlyContinue
    Passo 'Removendo as impressoras virtuais e a porta'
    Get-Printer | Where-Object PortName -eq $NomePorta | ForEach-Object {
      Write-Host "    $($_.Name)"
      Remove-Printer -Name $_.Name
    }
    if (Get-PrinterPort -Name $NomePorta -ErrorAction SilentlyContinue) { Remove-PrinterPort -Name $NomePorta }
    Start-Sleep -Seconds 2
    exit 0
  } catch {
    Write-Host "Erro: $($_.Exception.Message)" -ForegroundColor Red
    Read-Host 'Aperte Enter para fechar'
    exit 1
  }
}

$Dir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Dados = Join-Path $env:LOCALAPPDATA 'impressora-virtual'

Passo 'Desligando a impressora virtual'
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -like "*$Dir*dist*server.js*" } |
  ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName Terminate | Out-Null }

Passo 'Pedindo permissão de administrador (o Windows vai perguntar)'
$proc = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -ArgumentList @(
  '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Admin'
)
if ($proc.ExitCode -ne 0) { throw 'A parte de administrador não terminou.' }

if (Test-Path $Dados) {
  $resp = Read-Host "Apagar também o histórico de impressões ($Dados)? [s/N]"
  if ($resp -match '^[sS]') { Remove-Item -Recurse -Force $Dados }
}

Write-Host ''
Write-Host 'Pronto! A impressora virtual foi removida.' -ForegroundColor Green
Write-Host "A pasta do programa ($Dir) pode ser apagada à mão."
