# Security policy

Jadhr keeps readers' notes, texts and accounts, so we take security reports seriously.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem. Report it privately through GitHub:

1. Go to the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Describe what you found, how to reproduce it, and what an attacker could do with it.

You can write in Arabic or English. We aim to acknowledge a report within a few days and to keep you informed until it is fixed. We credit reporters in the fix's notes unless you ask us not to.

## In scope

- The web app (`apps/web`), the API (`services/api`), the embedding service (`services/embed`) and the production configuration (`infra/`).
- Anything that could expose a reader's data, let someone act as another reader, bypass the editorial review, alter the Quranic text a reader sees, or take the service down cheaply.

## Out of scope

- Findings that need a compromised device or browser.
- Rate-limit tuning on a local development setup.
- Reports produced only by automated scanners, without a demonstrated impact.

## Supported versions

Security fixes go into the default branch and the next release.

---

## سياسة الأمان

لا تفتح بلاغًا عامًا عن ثغرة أمنية. أبلغ عنها سرًّا من تبويب Security في المستودع، ثم اختر Report a vulnerability، واذكر ما وجدته وكيف يُعاد إنتاجه وأثره. تستطيع الكتابة بالعربية أو بالإنجليزية، وسنردّ عليك ونبقيك على اطلاع حتى يُصلح الخلل.
