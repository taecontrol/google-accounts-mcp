import { withUploadLink } from "./uploads/link";
import { withDownloadLink } from "./downloads/link";
import { scheduled } from "./approvals/scheduled";
import { withOwnerGate } from "./owner/gate";
import { oauthServer } from "./oauth/server";
import { withClientFilter } from "./oauth/clients";
import { withPrivacyPage } from "./http/privacy";

export default {
  scheduled,
  fetch: withPrivacyPage(
    withOwnerGate(withDownloadLink(withUploadLink(withClientFilter(oauthServer.fetch)))),
  ),
} satisfies ExportedHandler<Env>;
