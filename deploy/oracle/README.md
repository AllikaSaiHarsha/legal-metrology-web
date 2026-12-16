# LegalMetrics on Oracle with public HTTPS

> **Optional self-hosting guide.** The active hosted application uses [Vercel and Supabase](../../docs/vercel-supabase.md). The [manual fallback](../../docs/operations.md#rollback) uses Render. No Oracle VM, capacity check or new network is needed for either deployment. Check tenancy limits, expected costs and backup recovery before considering an independent installation.

The web dashboard, mobile sign-in and signed evidence uploads share one HTTPS origin. No VPN or USB bridge is needed. A public address does not grant access to inspections. The worker, PostgreSQL and storage admin interfaces have no published ports. The internal gateway binds only to loopback.

## Before creating a VM

Check [Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) in the account’s home region. If the allowance is unused, target one Ubuntu 24.04 Arm VM.Standard.A1.Flex with at most 2 OCPUs, 12 GB RAM and a 50 GB boot volume. Check remaining tenancy capacity and pricing first. Do not enable paid services. PostgreSQL runs on the VM. Oracle can reclaim idle instances.

Use the VM’s stable public IPv4 address or point a DNS A record that you control at that address. Do not publish an AAAA record unless you have separately configured IPv6. Allow inbound TCP 80 and 443 in both the OCI network and the host firewall. Restrict SSH to your management address. Do not open application, storage or database ports. Only use this setup on a fresh VM dedicated to this app.

## First startup

Install Docker Engine with the Compose plugin, Python 3, curl, Nginx and [Certbot 5.4 or newer](https://letsencrypt.org/2026/03/11/shorter-certs-certbot/) with automatic renewal enabled. Use a trusted operator with Docker and sudo access. Keep the two source trees side by side with the names below.

    legal-metrology-web/deploy/oracle
    legal-metrology-backend

If using the source kit, verify it and extract both archives on the VM in the same empty directory.

    sha256sum -c SHA256SUMS
    tar -xzf web.tar.gz
    tar -xzf vision.tar.gz

Then run these commands from that directory.

    cd legal-metrology-web/deploy/oracle
    python3 configure.py
    docker compose config --quiet
    bash first-start.sh
    docker compose ps
    bash public-https.sh

Enter only the public domain or IPv4 address when prompted. Configure the Gemini key privately on the server and confirm the intended quota and billing tier before scanning. The configuration script creates per-service secrets in a local file. Never share this file or the unredacted Compose configuration. First startup initializes only an empty database and creates a new administrator. If setup is interrupted, check migration and account state before retrying. Do not replace secrets or reset an existing database.

The HTTPS helper prompts via Certbot for certificate registration. Review the terms directly. Port 80 serves the ACME challenge and redirects ordinary navigation to HTTPS. Other plaintext methods are refused. The script checks the TLS endpoint, renewal timer and renewal dry run. IP certificates are short-lived and must renew automatically. Keep port 80 reachable for renewals. Check the renewal timer and certificate expiry regularly.

## End-to-end verification

Open the new HTTPS address on cellular data. Stop if a certificate warning appears. Sign in to the web dashboard and create a test officer. On the updated Android preview enter the same HTTPS address without any API suffix. Sign in with the new officer account and test one non-sensitive package. Verify the report, nine fields, highlights, receipt and visit progress. Repeat after disconnecting and restarting the phone, then reconnect and verify there is only one receipt. The old USB preview account and data are separate.

Keep the original host and database available until old queues are drained. Back up the PostgreSQL database, evidence volume and service secrets securely, then test restoration together before handling real evidence. Stop writes and preserve both volumes before rolling back container versions. A new empty database needs its own workspace address. Never delete volumes as a recovery step.
