<h1 align="center">🌾 Phone Farm</h1>

<p align="center">
  <b>Sua fazenda de celulares Android local — com um agente de IA que testa seu app antes de você publicar.</b>
</p>

<p align="center">
  <b>Português</b> · <a href="./README.en.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/Wellington-HMV/phone-farm/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/Wellington-HMV/phone-farm?label=instalador%20Windows"></a>
  <a href="./LICENSE"><img alt="MIT" src="https://img.shields.io/badge/licen%C3%A7a-MIT-green"></a>
  <img alt="Android" src="https://img.shields.io/badge/Android-AVD%20%2B%20USB-3DDC84?logo=android&logoColor=white">
  <img alt="Node" src="https://img.shields.io/badge/Node-18%2B-339933?logo=node.js&logoColor=white">
  <a href="https://github.com/Wellington-HMV/phone-farm/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/Wellington-HMV/phone-farm?style=social"></a>
</p>

<p align="center">
  <img src="docs/img/painel.png" alt="Painel do Phone Farm com um emulador Android espelhado ao vivo" width="900">
</p>

**Phone Farm** transforma seu PC numa **fazenda de celulares Android** para QA:

- 📱 **Emuladores pela interface** — cria, sobe e derruba AVDs com um clique; device físico via USB também.
- 🪞 **Espelho ao vivo** de todas as telas numa grade, com **controle total** (toque, arraste, teclas, texto, URL, rotação).
- 📦 **APK em lote**, gravação de tela e **roteiros de automação** rodando em vários devices de uma vez.
- 🤖 **Agente testador com IA** — um Claude usa seu app como **pessoas reais** (idosa com fonte 200%, usuário que
  digita errado, quem usa tema escuro…) e devolve **problemas com screenshots**, do mais grave ao menos grave.
- 🔒 **Tudo local** — sem nuvem de devices, sem mensalidade; o agente só toca no device dele.

<p align="center">
  <img src="docs/img/agente-resultado.png" alt="Resultado do agente testador: problemas por severidade com screenshots" width="560">
</p>

## Começo rápido

**Windows:** baixe o instalador em [Releases](https://github.com/Wellington-HMV/phone-farm/releases/latest)
(precisa do [Android Studio](https://developer.android.com/studio) para os emuladores).

**Qualquer SO (código):**

```bash
git clone https://github.com/Wellington-HMV/phone-farm.git
cd phone-farm && npm install && (cd server && npm install)
npm start            # http://localhost:4000 — sem Android SDK, abre em modo demonstração (mock)
```

Para o agente testador: [Claude Code](https://docs.claude.com/en/docs/claude-code) instalado e logado.
Detalhes em [🤖 Agente testador](#-agente-testador-ia-testa-seu-app-antes-de-publicar).

> Painel de QA/testes/automação **próprios** — não destinado a fraude, multi-conta ou
> burla de Termos de Serviço de apps. Arquitetura e decisões em [`PLANO.md`](./PLANO.md).

> **Interação:** grade = espelho (só visual); **duplo-clique** ou ⤢ expande; modal =
> toque/arraste/long-press + Back/Home/Power/Vol/Girar/URL/texto/APK/gravar.
>
> Stack: **React + Vite + Tailwind** no front; **Node + Express + WebSocket** no back, com
> streaming **MJPEG** leve (downscale via `sharp`).

## Pré-requisitos

### Obrigatório

- **Node.js 18+** (e `npm`; para rodar os testes do servidor, Node 22.3+) — [nodejs.org](https://nodejs.org)
- **Git** p/ clonar o repositório

> Só isso já roda o app em modo **mock** (devices falsos) — útil p/ conhecer a UI
> ou desenvolver o frontend sem nenhum Android por perto.

### Para devices reais (emuladores / USB)

- **Android SDK** (instalar o [Android Studio](https://developer.android.com/studio)
  já basta) com `emulator`, `platform-tools` e `cmdline-tools`.
- Variável de ambiente `ANDROID_HOME` (ou `ANDROID_SDK_ROOT`) apontando p/ o SDK.
  - Windows (padrão): `%LOCALAPPDATA%\Android\Sdk`
  - Linux/macOS (padrão): `~/Android/Sdk` / `~/Library/Android/sdk`
- Pelo menos 1 **system-image** + 1 AVD (crie no Android Studio ou pela própria UI
  via "+ Provisionar").
- **Virtualização** ligada na BIOS (WHPX no Windows / KVM no Linux) p/ emulador acelerado.
- Device físico via USB: ative **Depuração USB** nas opções de desenvolvedor e
  confira com `adb devices`.

## Como rodar — passo a passo

### 1. Clonar e instalar

```bash
git clone https://github.com/Wellington-HMV/phone-farm.git
cd phone-farm
npm install               # deps do front
cd server && npm install  # deps do back
cd ..
```

### 2. Subir (produção — 1 processo só, recomendado)

O backend serve o frontend buildado (`dist/`) + API + WebSocket na **mesma porta**.

```bash
npm start                 # build do front + sobe o backend → http://localhost:4000
```

Abra **http://localhost:4000**. Com SDK instalado, os AVDs aparecem na barra
**Emuladores (AVD)** — clique ▶ p/ subir um. Sem SDK, entra em modo mock.

Já buildado antes? `npm run serve` pula o build (backend serve o `dist/` existente).
Force a fonte: `FORCE_MOCK=1` (mock) ou `FORCE_ADB=1` (adb) antes do comando.

### 3. Dev — 2 processos (hot reload)

```bash
# terminal 1 — backend (porta 4000)
cd server && npm run dev

# terminal 2 — frontend (porta 5173, proxia /api e /ws p/ o backend)
npm run dev
```

Abra **http://localhost:5173** (frontend com hot reload).

## 🔌 Device USB no navegador (WebUSB — zero instalação)

Em **Chrome/Edge** dá pra controlar um Android **físico via cabo USB direto no
navegador**, sem instalar adb nem o agente. Clique em **🔌 Device USB** no header,
escolha o aparelho no prompt do navegador e aceite **Depuração USB** no celular.

- ✅ **Zero instalação** — protocolo ADB falado pelo browser via WebUSB ([Tango/ya-webadb](https://github.com/yume-chan/ya-webadb)).
- ✅ Espelho ao vivo (loop `screencap`), **toque** (clique), **swipe** (arraste) e teclas (Back/Home/Recentes/Power/Vol).
- ✅ Tudo roda na máquina do usuário; nada sai do navegador.
- ❌ Só **Chromium** (sem Firefox/Safari) e só **device físico** — emulador (AVD) é binário local, precisa do agente.
- 📦 Os pacotes ADB são carregados **sob demanda** (code-split) — quem não usa USB não baixa.

> Combina com a casca hospedada: WebUSB cobre device físico sem instalar nada; o
> agente local (abaixo) cobre emuladores e o resto.

## Casca web hospedada (usar o hardware da própria máquina pelo navegador)

A UI pode ser **hospedada** (ex.: GitHub Pages) e controlar o **hardware da máquina
do usuário** — desde que ele rode o **agente local** e pareie. A página web não
acessa adb/emulador direto (sandbox do browser proíbe); ela conversa com o agente
que roda no PC dele.

```
[navegador: casca web hospedada]  ──token──▶  [agente local :4000]  ──▶  adb / emulador
        (qualquer domínio)        ◀── WS ───   (só 127.0.0.1)
```

**Como usar:**

1. O usuário roda o agente (= este backend) na máquina dele:
   ```bash
   git clone https://github.com/Wellington-HMV/phone-farm.git
   cd phone-farm && npm install && cd server && npm install && npm start
   ```
2. O agente imprime no console a **URL** (`http://localhost:4000`) e um **token**.
3. Na casca web, ele cola URL + token na tela de pareamento → pronto, controla os
   devices da própria máquina pelo navegador.

**Segurança (por que é seguro ceder isso):**

- O agente escuta **só `127.0.0.1`** — a LAN não alcança (use `PF_BIND=0.0.0.0` p/ expor, por sua conta).
- Requisição **mesma-origem** (app desktop / `npm start`) passa **sem token** — zero atrito.
- Requisição **cross-origin** (casca hospedada) exige **token de pareamento** + origem
  permitida. Como o navegador sempre manda `Origin` cross-origin, **um site malicioso
  aberto noutra aba não consegue comandar seu adb** (não tem o token) — barra CSRF.
- Variáveis: `PF_TOKEN` (fixar token), `PF_WEB_ORIGINS` (csv de origens; default `*` =
  qualquer, mas token segue obrigatório), `PF_BIND` (interface).

> Publicar a casca: `npm run build:web` gera o bundle (base `/phone-farm/`). O workflow
> `.github/workflows/pages.yml` faz deploy no GitHub Pages a cada push na `main`.
> (Ative Pages em **Settings → Pages → Source: GitHub Actions**.)

## Stack

- **Frontend:** Vite 5 + React 18 + Tailwind 3.4 (Node 18 compatível)
- **Backend:** Node + Express (REST) + ws (WebSocket de estado ao vivo)
- **Device source:** `adb` real (USB/WiFi/redroid) com fallback mock automático

### API do backend
| Método | Rota | O quê |
|---|---|---|
| GET | `/api/health` | status + fonte |
| GET | `/api/devices` | lista de devices |
| GET | `/api/agent/options` | personas e missões do agente testador |
| GET | `/api/devices/:id/packages` | apps instalados no device (p/ escolher o que testar) |
| GET / POST | `/api/agent-runs` | lista / inicia execuções do agente (só com adb, não no mock) |
| GET | `/api/agent-runs/:id` | estado e veredito por device |
| POST | `/api/agent-runs/:id/cancel` | cancela a execução |
| GET | `/api/agent-runs/:id/file?device=&name=` | `report.md`, `findings.json` ou `shots/NN.png` |
| POST | `/api/devices/:id/action` | keyevent (`back\|home\|recents\|power`) |
| GET | `/api/devices/:id/screenshot` | PNG real via `adb screencap` (204 no mock) |
| GET | `/api/devices/:id/stream?fps=&w=&q=` | stream MJPEG ao vivo; `w`=largura (downscale), `q`=qualidade |
| POST | `/api/devices/:id/tap` | toque (`{x,y}` em coords reais do device) |
| POST | `/api/devices/:id/swipe` | arraste (`{x1,y1,x2,y2,ms}`) |
| POST | `/api/devices/:id/text` | digita texto (`{text}`) |
| POST | `/api/devices/:id/openurl` | abre URL no device (`{url}` → `am start VIEW`) |
| POST | `/api/devices/:id/rotate` | gira a tela (`{deg}` 0/90/180/270) |
| GET | `/api/images` | system-images instaladas + perfis de device (p/ provisionar) |
| GET | `/api/script/help` | ações suportadas + exemplo do roteiro |
| POST | `/api/devices/:id/script` | roda um roteiro (`{script}`) no device, passo a passo |
| POST | `/api/uploads` | sobe APK 1× (multipart `apk`) → `{token}` p/ reusar |
| POST | `/api/devices/:id/install` | instala APK por `{token}` (`adb install -r -g`) |
| GET | `/api/devices/:id/record?seconds=` | grava a tela e baixa o `.mp4` (`screenrecord`) |
| POST | `/api/provision` | (frontend) cria + sobe um AVD novo |
| GET | `/api/emulators` | lista AVDs e quais estão rodando |
| POST | `/api/emulators/:name/start` | sobe o AVD (janela oculta, porta fixa por AVD) |
| POST | `/api/emulators/:name/stop` | derruba o AVD |
| POST | `/api/emulators` | cria AVD (`{name}`) e já sobe |
| WS | `/ws` | push da lista a cada mudança |

### Fluxo emulador
1. Backend detecta o SDK → habilita emuladores locais.
2. UI lista os AVDs na barra **Emuladores (AVD)**; clique ▶ p/ subir.
3. O emulador sobe com janela oculta, o `adb` o detecta, e ele aparece na grade.
4. Modal: Back/Home/Recents/Power (keyevent adb), **Shot** (screencap real), **Parar emulador**.

### Portas dos emuladores
Cada AVD recebe uma porta de console fixa, gravada em disco e reutilizada a cada start (o serial `emulator-NNNN` não muda entre reinícios). Cada emulador usa 2 portas (console par + adb = +1).

| Variável | Padrão | Descrição |
|---|---|---|
| `PF_EMU_PORT_MIN` | `5554` | início da faixa |
| `PF_EMU_PORT_MAX` | `5584` | fim da faixa |
| `PF_EMU_PORTS_FILE` | `~/.phone-farm/emulator-ports.json` | onde o mapa AVD → porta é salvo |
| `PF_EMU_GPU` | `auto` | modo GPU do emulador |

A faixa padrão comporta 16 emuladores (5554–5584); para mais, aumente `PF_EMU_PORT_MAX`. Para rodar os testes do servidor (`npm test` na raiz ou em `server/`) use Node >= 22.3 (`--experimental-test-module-mocks`).

Faixa esgotada gera o erro `sem porta livre na faixa MIN–MAX — aumente PF_EMU_PORT_MAX` (ex.: `PF_EMU_PORT_MAX=5700`). O emulador roda com janela oculta (`-qt-hide-window`), não headless — mantém a GPU.

## Estrutura

```
src/                     # frontend
  main.jsx               # entrypoint React
  App.jsx                # orquestrador: filtros, agente, layout (usa useDevices)
  index.css              # Tailwind + keyframes (scanline)
  api/client.js          # REST + WebSocket client (devices + emuladores)
  hooks/useDevices.js    # estado ao vivo (fetch inicial + WS com reconnect)
  data/mock.js           # OSES + maps de status/teste (constantes de UI)
  components/
    FakeScreen.jsx       # tela animada (placeholder do stream contínuo)
    PhoneCard.jsx        # device no modo grade
    PhoneRow.jsx         # device no modo lista (denso)
    FocusModal.jsx       # zoom + AO VIVO + toque + Back/Home/Power/Vol/Girar/URL/texto
    LiveScreen.jsx       # stream MJPEG (<img>) + tap / long-press / swipe
    EmulatorBar.jsx      # barra de AVDs locais (start/stop)
    ProvisionModal.jsx   # criar AVD: nome + versão Android + perfil de device

server/                  # backend
  src/index.js           # Express + WS bootstrap + rotas (devices/emulador/stream/tap)
  src/manager.js         # DeviceManager: poll, merge status de teste, reconcilia emuladores
  src/emulators.js       # EmulatorManager: list/start/stop/create de AVDs locais
  src/stream.js          # MJPEG (multipart/x-mixed-replace) a partir do screencap
  src/frame.js           # downscale via sharp (PNG cheio → JPEG redimensionado)
  # APK: /api/uploads (multer) → /install por token; gravação: /record (screenrecord)
  src/devices/
    index.js             # chooseSource (adb quando disponível, senão mock)
    adbSource.js         # adb real — list/screenshot/input/tap/swipe/text (emulador + USB)
    mockSource.js        # fallback fake (sem SDK/adb)
```

## Funcionalidades

- Grade ajustável (4–7 col) **e** lista densa (escala p/ 10–50 telas)
- **Espelho ao vivo** (MJPEG) de cada device com controle: toque, arraste, teclas, texto, URL, rotação
- Emuladores pela UI: criar, subir e parar AVDs; devices USB via adb ou **WebUSB** no navegador
- Status por device: online / booting / offline; status de teste: idle / running / pass / incerto / fail + contadores no header
- Filtros (status, tipo, versão Android) e **agrupar por OS**
- Multi-seleção + ações em lote (APK, limpar dados, screenshot, reiniciar)
- **Roteiro de automação** (script) rodando em vários devices
- **🤖 Agente testador**: IA usa seu app como personas reais e devolve problemas com print
- App desktop (Electron) com instalador Windows

## Próximos passos

Trabalho em aberto (detalhes em [`PLANO.md`](./PLANO.md)):
1. Agente: gravar o caminho percorrido como roteiro reexecutável, sem gastar modelo ([#1](https://github.com/Wellington-HMV/phone-farm/issues/1)).
2. Agente: agrupar achados parecidos entre devices ([#2](https://github.com/Wellington-HMV/phone-farm/issues/2)).
3. Testar e documentar no Linux e macOS ([#3](https://github.com/Wellington-HMV/phone-farm/issues/3), bom para começar).
4. Tela mais fluida que o MJPEG (ex.: scrcpy) e redroid (Android em container).
5. Config externável (porta, SDK, AVDs a subir automaticamente).

## App desktop / instalador (Electron)

Empacota tudo num app de desktop: a janela abre a UI e, por dentro, sobe o backend
(que serve front + API + WS). 1 processo, 1 clique.

```bash
npm run build                 # gera dist/ (front)
cd server && npm install      # deps do backend (vão junto no pacote)
cd ../desktop && npm install  # electron + electron-builder
npm start                     # roda o app desktop (dev)
npm run dist                  # gera o instalador Windows em desktop/release/
```

O instalador **não** inclui o Android SDK/emulador — o usuário instala o SDK e aceita
os termos do Google (ver `LICENSE`). O app apenas orquestra via `adb`/`emulator`.

## Roteiro de automação (script)

Botão **▶ Script** na toolbar abre um editor. 1 ação por linha; roda nos devices
**selecionados** (ou todos online) em paralelo, com resultado passo a passo.

```
# 1 ação por linha · # = comentário · coords 0–1
key home              # back | home | recents | power | volup | voldown
tap 0.5 0.92
swipe 0.5 0.8 0.5 0.25 300
text Olá mundo        # precisa de um campo de texto focado
openurl https://example.com
rotate 90
wait 800              # ou: sleep 800
```

Falha num passo não aborta o roteiro — cada passo reporta ✓/✕. Mesmas ações do
controle manual (via `adb input`). Servidor de automação completo (Appium) é futuro.

## 🤖 Agente testador (IA testa seu app antes de publicar)

Botão **🤖 Testar app**: em cada device selecionado (ou todos online), um agente
**Claude Code** interpreta uma **persona** (ex.: Dona Lúcia, 68 anos, fonte grande;
Seu Jorge, fonte 200%; Bruno, que digita dados errados de propósito), usa o app como
usuário real e devolve **problemas com screenshots**, do mais grave ao menos grave.
O resultado vira o status do card: ✕ se achou bloqueador/grave; **? incerto** se não achou
nada grave mas o agente esgotou os turnos (viu pouco) ou não conseguiu confirmar o bug; ✓ só
quando terminou de testar sem nada grave.

Missões: **explorar** como usuário novo · **testar uma funcionalidade** (você descreve) ·
**reproduzir um bug** (sim/não/incerto por device) · **relatório de melhorias**.

Requisitos: [Claude Code](https://docs.claude.com/en/docs/claude-code) instalado e com
login (`claude` no PATH, ou `PF_CLAUDE_BIN`), app já instalado nos devices (📦 Instalar APK).

- Custo: usa sua cota do Claude — ~US$ 0,15–0,55 por device com Sonnet; Haiku é mais barato.
- Cada agente só tem duas ferramentas (`screen` = screenshot + elementos + acessibilidade +
  crashes do logcat; `act` = toque/gesto/texto **no próprio device**). Sem `adb` livre, sem
  rede, sem MCP, sem as configurações do seu Claude Code (`--setting-sources project`).
- Fonte e tema do device mudam durante o teste e voltam no fim. Trocar idioma exige imagem
  `google_apis` (as com Play Store não deixam `adb root`).
- Relatórios e screenshots: `~/.phone-farm/agent-runs/<execução>/<device>/`.
- Se o agente gastar todos os turnos sem escrever o relatório, a mesma sessão é retomada
  (`--resume`, até 12 turnos) só para escrevê-lo.
- RAM: cada emulador + agente pesa. Em máquina de 32 GB, deixe os AVDs com 2–4 GB e comece
  com 1–2 devices por execução.
- Use emulador/contas de teste: o agente toca em tudo, e as telas vão para o provedor do modelo.

<img src="docs/img/agente-historico.png" alt="Histórico de execuções do agente testador" width="560">

> **Dica:** emulador com pouca RAM (2 GB) ou GPU por software trava o *System UI* e gera
> falsos "app não responde". Use 3–4 GB e aceleração de GPU para resultados confiáveis.

Ideia, personas e ferramentas adaptadas do
[mobile-agent-testers](https://github.com/pierridotite/mobile-agent-testers) (MIT) — aqui
rodando local, sem GitHub Actions.

## Licença

**MIT** — use, modifique e distribua à vontade (ver [`LICENSE`](./LICENSE)).
O projeto **não** inclui nem redistribui o Android SDK/emulador — esses são do
Google e o usuário instala/aceita os termos por conta própria (ver [`NOTICE`](./NOTICE)).

## Marca

A identidade é o 🌾 + **PhoneFarm** (azul `#38bdf8` sobre fundo escuro `#020617`).
Favicon e ícone do header usam o emoji 🌾.

## Protótipo standalone

`prototype/index.html` — versão single-file (React+Tailwind via CDN), abre num
server estático qualquer. Mantida só como referência rápida; o app real é este scaffold.
