# EchoZine architecture

EchoZine treats a story as a set of scenes that can carry media and replies. A reply stores both the scene it belongs to and its normalized position on that scene. That makes a voice response part of the moment being discussed, rather than a detached comment under the whole story.

## Request and storage flow

```mermaid
flowchart LR
  Reader[Reader or creator browser]
  Auth[Amplify Gen 3 Auth]
  Data[Amplify managed PostgreSQL and Data API]
  Media[EchoZine media API]
  S3[(Private S3 media bucket)]

  Reader -->|Sign in and access token| Auth
  Reader -->|Story, scene, and reply requests| Data
  Data -->|RLS checks owner, visibility, and reply rules| Reader
  Reader -->|Request upload or playback URL| Media
  Media -->|Authorize asset ownership and story access| Data
  Media -->|Short-lived presigned URL| Reader
  Reader -->|Upload or play image and audio| S3
  Reader -->|Private link unlock| Media
  Media -->|Atomic open claim and session validation| Data
```

## Core interaction

1. A creator writes a memory and shapes it into scenes. Photos and narration remain optional.
2. The browser asks the media API for a narrowly scoped, short-lived upload URL. The API records the media owner and content type, then presigns the private S3 upload.
3. The story row stores media asset IDs and scene data in PostgreSQL. It does not store the media bytes.
4. Row-level security controls which stories can be read and which records an account can change. Public readers can read public stories. Only the owner can change a story. A signed-in reader can create a reply to a public story.
5. A reply stores `scene_index`, `x`, and `y`, along with optional text or voice media. The reader can return to the exact scene and location that received the reply.
6. For a private share, the creator sets an expiry, a two- or three-unlock cap, optionally binds the one-use link to a verified email, and can add a passphrase. The media API hashes the random link secret and salted-hashes the passphrase. An atomic database function claims one successful unlock and creates a short-lived viewing session. Private story content and media are returned only while the share and session remain valid. Email-bound invites are checked by Amplify Auth claims and a recipient-only row-level security policy. The creator copies and sends the invite link themselves.
7. The studio autosaves its draft to browser storage, including the compressed photos and recorded audio, without sending draft content to the backend. A creator can add narration transcript text to a story. Readers see it in a collapsible, screen-reader-accessible block below the audio player.

## Security boundaries

- Browser code receives only the Amplify publishable key. Authorization is enforced by the authenticated Data API and PostgreSQL row-level security.
- S3 objects are private. The API returns short-lived signed URLs after checking the asset's permitted access path.
- Story deletion first makes the story private, then removes its media and related records. Account deletion uses the same cleanup path.
- Media types and upload size are checked before a signed upload is issued. Uploads are limited to 10 MB per object.
- Share rows and sessions have no browser grants. The media API checks the creator's account before creating or revoking a share, and validates the session against the share before returning private content or a media URL.
- A limited-access link counts successful unlocks. It does not identify unique people. A recipient can reuse a session in the same browser tab until it expires, and already-issued media URLs remain usable for up to one minute.
- Browser drafts are local to that browser and are not synchronized across devices. Clearing browser site data removes the draft. A recipient-specific invite requires a verified account using the invited email address.
- S3 objects continue using S3-managed AES-256 encryption at rest. Customer-managed KMS keys are not needed for expiry, open limits, or passphrase checks.

## Reliability choices

- The reader uses native browser audio controls. If a short-lived narration URL expires, the reader requests a fresh URL once, then resets its retry guard after audio data loads. Scene photos use the same recovery idea with an image-load check and a gradient fallback.
- Ambient sound uses the Web Audio API. Turning it off fades the output and stops its source nodes so repeated toggles do not leave background audio sources running.
- Narration and scene-photo URL recovery have automated regression tests. `npm test` runs them with Node's built-in test runner, and `npm run build` checks the production bundle.

## Local development

See the [README](README.md) for Node requirements, local frontend startup, and Amplify environment notes. Do not commit `.secrets/` or local environment files.
