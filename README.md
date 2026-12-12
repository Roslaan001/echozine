# EchoZine: Lagos Place Stories

EchoZine helps Lagos residents turn a remembered place or route into a short, scene-by-scene story made from their own words, photos, and recorded narration. Readers can leave a voice reaction attached to a particular scene.

**Competition category:** Personal Expression (`#personal-expression`)

## The problem

A phone photo can show a bus stop or waterfront, but it rarely preserves the sounds, small details, and personal context that make a place memorable. Voice notes can hold those details, but they are hard to browse alongside the specific place and moment they describe. EchoZine explores a simple format for keeping the image, narration, and place together.

The first audience is a Lagos resident who wants to preserve a familiar route or neighborhood memory and share it with friends who recognize the place. The Lagos dawn story in this prototype is an illustrative sample, not a real interview or a claim about every resident's experience.

## Live preview

[Open EchoZine on AWS Amplify](https://preview-sn6u--echozine-proto.amplify.app).

## What works in this prototype

- Browse the Lagos sample story and a secondary Kyoto sample, with scene navigation and ambient audio.
- Add up to six local photos, type story text, record narration in the browser, and create a scene-based preview.
- Record a short voice reaction and pin it to a scene in the current browser session.
- Preview locally selected photos and audio without uploading them.

Generated stories and reactions are temporary browser previews. The app does not yet persist, publish, or share user-created stories between visitors. This version does not call Amazon Transcribe, Amazon Bedrock, S3, or a database. The AWS Amplify hosting URL serves the static web app; no AWS AI processing is claimed.

## Run locally

Open `public/index.html` in a browser, or serve the `public` directory over localhost. The prototype has no package install or build step. Microphone recording requires permission and HTTPS or localhost.

## AWS Agent Toolkit

The AWS Agent Toolkit Amplify skill (`aws-amplify`) was installed for Codex and used while preparing and deploying this app. I used the skill's Gen 3 hosting guidance and deployed the static site with `aws amplifygen3 deploy --app echozine-proto --env preview --prebuilt public`. The installation check was captured with `aws agent-toolkit list-installed-skills --agent codex --output json`; the private capture is retained outside this public repository.

## Source repository

[EchoZine on GitHub](https://github.com/Roslaan001/echozine).

## License

MIT. See [LICENSE](LICENSE).
