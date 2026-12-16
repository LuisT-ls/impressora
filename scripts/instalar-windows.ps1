# Instala a impressora virtual de etiquetas no Windows:
#   1. confere o Node.js (e oferece instalar pelo winget);
#   2. compila o projeto;
#   3. cria a tarefa "Impressora Virtual", que liga o servidor sozinho ao entrar no Windows;
#   4. cria a impressora "Etiquetas-Virtual" (porta TCP/IP 127.0.0.1:9100) e, se você quiser,
#      uma impressora a mais para cada driver de etiquetas instalado (Zebra, Argox...).
#
# Uso: dois cliques em instalar-windows.cmd (na mesma pasta), ou no PowerShell:
#      powershell -ExecutionPolicy Bypass -File scripts\instalar-windows.ps1 [-SemImpressora]
param(
  [switch]$SemImpressora,
  # Uso interno: a parte que precisa de administrador roda numa segunda janela.
  [string]$Admin
)

$ErrorActionPreference = 'Stop'
$Fila = 'Etiquetas-Virtual'
$NomeTarefa = 'Impressora Virtual'
$NomePorta = 'IMPRESSORA_VIRTUAL'
$DriverTexto = 'Generic / Text Only'

function Passo($texto) { Write-Host "==> $texto" -ForegroundColor Cyan }

# ---------------------------------------------------------------------------------------------
# Parte de administrador: tarefa de inicialização e impressoras.
# ---------------------------------------------------------------------------------------------
if ($Admin) {
  try {
    $cfg = Get-Content -Raw -Encoding UTF8 $Admin | ConvertFrom-Json

    Passo "Criando a tarefa `"$NomeTarefa`" (liga sozinha ao entrar no Windows)"
    # conhost --headless roda o Node sem abrir janela.
    $acao = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" `
      -Argument "--headless `"$($cfg.node)`" --env-file=`"$($cfg.envFile)`" `"$($cfg.dir)\dist\server.js`"" `
      -WorkingDirectory $cfg.dir
    $gatilho = New-ScheduledTaskTrigger -AtLogOn -User $cfg.usuario
    $principal = New-ScheduledTaskPrincipal -UserId $cfg.usuario -LogonType Interactive -RunLevel Limited
    $opcoes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
      -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $NomeTarefa -Action $acao -Trigger $gatilho -Principal $principal `
      -Settings $opcoes -Description 'Impressora virtual de etiquetas (ZPL, PPLA, PPLB)' -Force | Out-Null

    if (-not $cfg.semImpressora) {
      Passo "Criando a porta $NomePorta (127.0.0.1:$($cfg.portaRaw))"
      $porta = Get-PrinterPort -Name $NomePorta -ErrorAction SilentlyContinue
      if ($porta) {
        # Para trocar o número da porta, recria.
        Get-Printer | Where-Object PortName -eq $NomePorta | Remove-Printer
        Remove-PrinterPort -Name $NomePorta
      }
      Add-PrinterPort -Name $NomePorta -PrinterHostAddress '127.0.0.1' -PortNumber $cfg.portaRaw

      $impressoras = @(@{ nome = $Fila; driver = $DriverTexto }) + @($cfg.extras)
      foreach ($imp in $impressoras) {
        if (-not $imp) { continue }
        Passo "Criando a impressora `"$($imp.nome)`" (driver $($imp.driver))"
        if (-not (Get-PrinterDriver -Name $imp.driver -ErrorAction SilentlyContinue)) {
          Add-PrinterDriver -Name $imp.driver
        }
        if (Get-Printer -Name $imp.nome -ErrorAction SilentlyContinue) { Remove-Printer -Name $imp.nome }
        Add-Printer -Name $imp.nome -DriverName $imp.driver -PortName $NomePorta `
          -Comment 'Impressora virtual de etiquetas: mostra a etiqueta na tela, sem papel'
      }
    }
    Passo 'Ligando a impressora virtual'
    Start-ScheduledTask -TaskName $NomeTarefa
    Write-Host ''
    Write-Host 'Parte de administrador concluída.' -ForegroundColor Green
    Start-Sleep -Seconds 2
    exit 0
  } catch {
    Write-Host ''
    Write-Host "Erro: $($_.Exception.Message)" -ForegroundColor Red
    Read-Host 'Aperte Enter para fechar'
    exit 1
  }
}

# ---------------------------------------------------------------------------------------------
# Parte normal (sem administrador)
# ---------------------------------------------------------------------------------------------
$Dir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Dados = Join-Path $env:LOCALAPPDATA 'impressora-virtual'
$PortaWeb = if ($env:PORT) { [int]$env:PORT } else { 9180 }
$PortaRaw = if ($env:RAW_PORT) { [int]$env:RAW_PORT } else { 9100 }

function Atualizar-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
    [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Versao-Node {
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $cmd) { return 0 }
  return [int]((& $cmd.Source -p 'process.versions.node.split(".")[0]') | Out-String).Trim()
}

Passo 'Verificando o Node.js'
if ((Versao-Node) -lt 22) {
  Write-Host 'É preciso o Node.js 22 ou mais recente.' -ForegroundColor Yellow
  if (Get-Command winget.exe -ErrorAction SilentlyContinue) {
    $resp = Read-Host 'Instalar agora pelo winget? [S/n]'
    if ($resp -notmatch '^[nN]') {
      winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
      Atualizar-Path
    }
  }
  if ((Versao-Node) -lt 22) {
    Write-Host 'Instale o Node.js (versão LTS) em https://nodejs.org, feche esta janela e rode o instalador de novo.' -ForegroundColor Red
    exit 1
  }
}
$Node = (Get-Command node.exe).Source
Write-Host "Node.js $(& $Node --version) em $Node"

Passo 'Desligando a impressora virtual, se já estiver ligada'
Stop-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -like "*$Dir*dist*server.js*" } |
  ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName Terminate | Out-Null }

if (Test-Path (Join-Path $Dir '.pacote-pronto')) {
  # Veio do zip pronto (GitHub Releases): já está compilado.
  Passo 'Pacote pronto: nada para compilar'
} else {
  Passo 'Instalando dependências e compilando (leva alguns minutos)'
  Push-Location $Dir
  try {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'npm ci falhou' }
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'npm run build falhou' }
  } finally { Pop-Location }
}

Passo "Preparando a pasta de dados ($Dados)"
New-Item -ItemType Directory -Force -Path $Dados | Out-Null
$EnvFile = Join-Path $Dados 'impressora.env'
# UTF-8 sem BOM: o Node não aceita o BOM, e o nome do usuário pode ter acento.
[IO.File]::WriteAllLines($EnvFile, [string[]]@(
  "PORT=$PortaWeb",
  "RAW_PORT=$PortaRaw",
  "DATA_DIR=$Dados",
  "LOG_FILE=$(Join-Path $Dados 'impressora.log')"
), (New-Object Text.UTF8Encoding $false))

# Drivers de etiquetas já instalados: cada um pode virar uma impressora virtual a mais, para ver
# a etiqueta exatamente como o driver a mandaria para a impressora real.
$extras = @()
if (-not $SemImpressora) {
  $drivers = @(Get-PrinterDriver -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'ZDesigner|Zebra|Argox|Seagull|TSC|Elgin|Datamax|Godex|Honeywell|Intermec' } |
    Select-Object -ExpandProperty Name -Unique)
  if ($drivers.Count -gt 0) {
    Write-Host ''
    Write-Host 'Encontrei drivers de impressora de etiquetas neste computador.' -ForegroundColor Cyan
    Write-Host 'Para cada um, posso criar uma impressora virtual a mais que usa o mesmo driver:'
    Write-Host 'serve para programas que imprimem "como imagem" (veja docs\onde-testar.md).'
    foreach ($d in $drivers) {
      $resp = Read-Host "Criar `"$Fila ($d)`"? [S/n]"
      if ($resp -notmatch '^[nN]') { $extras += @{ nome = "$Fila ($d)"; driver = $d } }
    }
  }
}

$cfgPath = Join-Path $Dados 'instalacao.json'
@{
  node = $Node; dir = $Dir; envFile = $EnvFile; portaRaw = $PortaRaw
  usuario = "$env:USERDOMAIN\$env:USERNAME"; semImpressora = [bool]$SemImpressora; extras = $extras
} | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 -Path $cfgPath

Passo 'Pedindo permissão de administrador (o Windows vai perguntar)'
$proc = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -ArgumentList @(
  '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Admin', "`"$cfgPath`""
)
if ($proc.ExitCode -ne 0) { throw 'A parte de administrador não terminou. Rode o instalador de novo.' }

Passo 'Esperando a impressora virtual responder'
$ok = $false
foreach ($i in 1..20) {
  Start-Sleep -Milliseconds 500
  try { Invoke-RestMethod "http://127.0.0.1:$PortaWeb/api/health" | Out-Null; $ok = $true; break } catch {}
}
if (-not $ok) {
  Write-Host "A impressora virtual não respondeu. Veja o log em $Dados\impressora.log" -ForegroundColor Red
  exit 1
}

Write-Host ''
Write-Host 'Pronto!' -ForegroundColor Green
Write-Host "  Tela da impressora:   http://127.0.0.1:$PortaWeb"
Write-Host "  Porta RAW:            127.0.0.1:$PortaRaw"
if (-not $SemImpressora) {
  Write-Host "  Impressora:           $Fila"
  foreach ($e in $extras) { Write-Host "                        $($e.nome)" }
}
Write-Host "  Log:                  $Dados\impressora.log"
Write-Host ''
Write-Host "Nos programas, escolha a impressora `"$Fila`" na hora de imprimir."
Start-Process "http://127.0.0.1:$PortaWeb"
