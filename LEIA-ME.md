# Rounds MMA: do Windows para a App Store

App nativo para iPhone (Expo / React Native, SDK 58). Ele é compilado nos Macs de nuvem da Expo (EAS Build) e enviado à Apple com o EAS Submit. Não é preciso ter um Mac.

## O que o app faz

- Tem rounds, descanso, preparação e aviso antes do fim, tudo configurável, e 6 treinos prontos (Amador, Profissional, Cinturão, Muay Thai, Sparring, Jiu-jitsu).
- Toca um sino no início do round, três badaladas no fim, um "tac-tac" no aviso e bipes nos 3 últimos segundos do descanso. O celular também vibra a cada aviso.
- **Funciona com a tela travada.** O app continua contando e tocando em segundo plano.
- **Funciona enquanto você grava vídeo com a Câmera** (iOS 18 ou mais novo). O som do app se mistura ao da gravação, e o sino entra no vídeo. A opção *Ajustes › Câmera › Gravar Som › Permitir Reprodução de Áudio* precisa estar ligada (ela já vem ligada).
- Toca mesmo com o iPhone no modo silencioso e não pausa a música que estiver tocando.
- Tem a opção "Manter tela ligada", que vem desligada.
- Os ajustes ficam salvos no aparelho. O app não coleta nenhum dado.

## Estrutura

```
App.tsx            tela principal, gaveta de ajustes e motor do relógio
src/timer.ts       fases, presets e formatação
src/sounds.ts      sons, vibração e áudio em segundo plano
assets/            ícone, splash e sons (.wav)
loja/              textos da App Store e screenshots 1320×2868
app.json           nome, bundle id, plugins
eas.json           perfis de build (preview e production)
```

## Passo a passo (Windows)

### 1. Conta de desenvolvedor Apple (só uma vez)
1. Ative a autenticação de dois fatores no seu Apple ID.
2. Inscreva-se como **Pessoa Física** em https://developer.apple.com/programs/enroll/ usando seu nome civil. A anuidade é de 99 USD, cobrada na moeda local.
3. Espere a aprovação, que chega por e-mail.

### 2. Preparar o PC (só uma vez)
1. Instale o **Node.js LTS**: https://nodejs.org
2. Descompacte esta pasta. Abra o **PowerShell** dentro dela e rode:
   ```powershell
   npm install
   npx eas-cli@latest login        # crie uma conta gratuita em expo.dev, se ainda não tiver
   npx eas-cli@latest init         # liga o projeto à sua conta Expo (grava o projectId no app.json)
   ```

### 3. Testar no seu iPhone antes de publicar (recomendado)
```powershell
npx eas-cli@latest build --platform ios --profile production
npx eas-cli@latest submit --platform ios --latest
```
- No build, entre com seu Apple ID quando o programa pedir. A EAS cria os certificados sozinha.
- O submit cria o app no **App Store Connect** e envia a versão para o **TestFlight**.
- No App Store Connect, abra *TestFlight* e adicione você e seus amigos como testadores pelo e-mail de cada um. Cada um instala o app **TestFlight** da App Store e recebe o Rounds MMA por lá. Amigos de fora da equipe passam por uma revisão rápida da Apple antes de receber.

### 4. Publicar na App Store
No App Store Connect (https://appstoreconnect.apple.com), abra *Apps › Rounds MMA*:
1. **Informações**: categoria *Saúde e Fitness* (secundária: *Esportes*) e o link da política de privacidade (veja `loja/LOJA.md`).
2. **Privacidade do app**: marque *Dados não coletados*.
3. **Preço**: Gratuito.
4. **Versão 1.0**: copie os textos de `loja/LOJA.md`, envie as 4 imagens de `loja/screenshots/` (tamanho 6,9"), escolha a versão enviada pelo TestFlight e preencha a classificação etária (4+).
5. **Notas para a revisão**: cole o texto da seção "Notas para o revisor" de `loja/LOJA.md`. Ele explica à Apple por que o app usa áudio em segundo plano.
6. Toque em **Enviar para revisão**.

### 5. Atualizações futuras
Mude `"version"` no `app.json` (por exemplo, 1.0.1) e rode de novo:
```powershell
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

## Se algo der errado
- **"Nome já está em uso"** ao criar o app: troque `"name"` no `app.json` e o nome no App Store Connect (por exemplo, "Rounds MMA Timer" ou "Sino de Rounds").
- **"Bundle identifier já existe"**: troque `ios.bundleIdentifier` no `app.json`, por exemplo, `com.seunome.roundsmma`.
- **Problemas de verificação**: rode `npx expo-doctor` e corrija o que ele apontar.

## Instalar de graça, sem conta paga (Sideloadly)

A cada envio para o GitHub, o workflow `.github/workflows/ios-ipa.yml` compila o app num Mac do GitHub e publica o arquivo `RoundsMMA.ipa` na página **Releases** do repositório.

1. No PC, instale o **iTunes** e o **iCloud** baixados do site da Apple (não use a versão da Microsoft Store). Depois instale o **Sideloadly** (https://sideloadly.io).
2. Ligue o iPhone no PC pelo cabo e toque em **Confiar** no celular.
3. No iPhone, ative o Modo de Desenvolvedor em *Ajustes › Privacidade e Segurança › Modo de Desenvolvedor*. O celular vai reiniciar.
4. No Sideloadly, arraste o `RoundsMMA.ipa`, digite seu Apple ID e clique em **Start**. Quando pedir, digite a senha e o código de verificação.
5. No iPhone, vá em *Ajustes › Geral › VPN e Gerenciamento de Dispositivos*, toque no seu Apple ID e em **Confiar**.

Com Apple ID gratuito, o app vale por 7 dias. Para renovar, ligue o cabo e repita o passo 4 com o mesmo arquivo; os ajustes salvos não se perdem. O limite é de 3 apps instalados desse jeito por iPhone.

## Testar o visual no PC (opcional)
```powershell
npx expo install react-dom react-native-web
npx expo start --web
```
No navegador, o som em segundo plano não funciona. Isso só funciona no iPhone.
