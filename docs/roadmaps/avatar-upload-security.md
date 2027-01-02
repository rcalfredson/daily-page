# Avatar upload security

Independent change for review after M2A (#587), before M2B. Applies only to new uploads to `POST /api/v1/users/:userId/uploadProfilePic`. Existing avatars, URLs and storage keys are untouched.

## Request and storage boundaries

1. [Application registration](../../app.js) puts the endpoint after locale and private cache middleware and before the generic URL-encoded and JSON parsers. [The route](../../server/api/v1/users.js) runs existing session and owner checks first. Unauthenticated requests retain their login redirect and other members receive 403. Normal authentication may still refresh a session.
2. [Multer](https://expressjs.com/en/resources/middleware/multer/) accepts one multipart file named `profilePic` and no additional parts or text fields. The parser limits file bytes to 5,242,880 inclusive even without Content-Length. Unsupported declarations are rejected at the file header. Rejected bodies may still be drained. This limit bounds file buffering per request, not bandwidth or total concurrent uploads.
3. [Image validation](../../server/services/profileImage.js) rechecks bytes and requires the JPEG or PNG signature to agree with the MIME type. Filename extensions do not determine acceptance. PNG chunk lengths, checksums and termination are checked. Animation chunks are refused even when a decoder would expose only the first frame. JPEG segment checks skip embedded thumbnails and reject missing end markers and additional images. Multi-picture JPEGs, including some phone photos with an auxiliary JPEG, may need exporting as an ordinary still. See the [PNG animation specification](https://www.w3.org/TR/png-3/#11acTL).
4. The same [Sharp input](https://sharp.pixelplumbing.com/api-constructor/) enforces 20,000,000 pixels, rejects decoder warnings and verifies format, dimensions and page count before the existing 500 × 500 fit-inside resize. Output is encoded as the verified format. PNG transparency survives. Only successfully processed bytes reach [S3 and the profile update](../../server/services/uploadProfilePic.js).
5. The [dashboard](../../views/dashboard.pug) offers JPEG and PNG, displays inline errors in a live region and allows retrying the same file. [Client validation](../../public/js/dashboard.js) saves a round trip for oversized files. Server enforcement is independent. Localized messages are in all 25 dashboard bundles.

| HTTP | Application code | Meaning |
| --- | --- | --- |
| 400 | MULTIPART | Invalid form, unexpected part or missing boundary |
| 413 | TOO_LARGE | More than 5 MiB |
| 415 | FORMAT | Unsupported or mismatched media type |
| 422 | TOO_MANY_PIXELS | More than 20 megapixels |
| 422 | ANIMATED | Animation or multiple images |
| 422 | INVALID | Empty, damaged or unreadable image |
| 500 | FAILED | Unexpected persistence failure |

Validation rejections leave existing objects and profile references unchanged. A storage write followed by a database failure can still leave an orphan. Replacement, removal and cleanup remain M2E work.

## Verification and rollout

Run from the repository root using Node 24. The focused [tests](../../spec/avatarUploadSpec.js) use real multipart parsing and decoding with stubbed persistence. The one-bit grayscale fixtures exercise the pixel limit without large full-color inputs.

```sh
npm run lint
node node_modules/eslint/bin/eslint.js public/js/dashboard.js
node node_modules/jasmine/bin/jasmine.js spec/avatarUploadSpec.js
node node_modules/jasmine/bin/jasmine.js
git diff --check
```

- Before release, confirm that any upstream body limit allows 5 MiB plus multipart overhead. Keep request timeouts and traffic controls in place. A proxy can return its own 413 before the application responds.
- Deploy the server, dashboard template, scripts, CSS and locale bundles together. Refresh workers and static caches. No migration, new dependency, storage permission or environment change is required.
- Check the picker and localized errors in light, dark and RTL views. Use an authorized test account in staging for successful uploads. Verify rejected inputs preserve the prior avatar, then retry with a valid transparent PNG and JPEG. Verify the header and dashboard update and persist on reload.
- Monitor response categories, memory and latency without logging file contents or personal data. If necessary, disable uploads while retaining existing image reads. Preserve server limits through any UI rollback.
