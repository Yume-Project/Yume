# Proposed inventory, costs and approval boundary

Status: the owner has approved an initial one-VM trial and merge after review/CI:
B2ats_v2, Ubuntu 24.04, Indonesia Central if available, one 64 GiB P6 and no dedicated
public IP, targeting a $0/month baseline. This is **not** approval for the paid
fallback scenarios below, paid backups or additional recurring resources. Estimates use the December 17, 2026 subscription investigation and
Indonesia Central retail meters, USD before taxes. They are planning figures,
not a guarantee of free service. Recheck rates and actual entitlement consumption
before and after any approved allocation.

## Approved trial inventory and unapproved alternatives

| Resource          | Quantity / proposed configuration                                                                      | Cost and status                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resource group    | 1, `rg-yume-prod`                                                                                      | Logical grouping; not yet created                                                                                                                       |
| VM                | 1, `vm-yume-prod`, Ubuntu 24.04 LTS x64, Standard_B2ats_v2, Indonesia Central, regional placement      | 2 vCPU / 1 GiB; user-confirmed 750 eligible hours/month; capacity untested                                                                              |
| OS disk           | 1, 64 GiB Premium SSD LRS P6, no paid bursting                                                         | $10.207/month unless exact managed-P6 benefit is established; initial trial approved; actual benefit consumption still needs reconciliation             |
| VNet/subnet       | 1 each, proposed `10.40.0.0/16` / `10.40.1.0/24`                                                       | Check overlap; no peering/NAT Gateway                                                                                                                   |
| NIC / NSG         | 1 each                                                                                                 | No public inbound app/SSH rules; outbound and recovery must be verified                                                                                 |
| Egress option A   | Explicitly nonprivate subnet (`defaultOutboundAccess: true`), no owned public IP                       | Approved trial choice; implicit outbound IP can change; must verify connectivity                                                                        |
| Egress option B   | 1 Standard static IPv4 on the NIC                                                                      | Paid fallback $0.005/hour; $3.65 at 730 hours; no inbound app exposure                                                                                  |
| Managed identity  | VM system-assigned identity                                                                            | Only needed for proposed private file backup access; not configured                                                                                     |
| Boot diagnostics  | Azure-managed storage, no custom account                                                               | [Managed diagnostic data is currently unbilled](https://learn.microsoft.com/en-us/azure/virtual-machines/boot-diagnostics); Serial Console prerequisite |
| File backups      | Optional pending approval: 1 Standard StorageV2 Hot LRS account, 1 private container, 14-day retention | Required off-VM backup decision before live acceptance; usage billed separately                                                                         |
| Deploy identity   | 1 Entra app/service principal + 1 OIDC federation + VM-scoped deployment role                          | No client secret; root-equivalent Run Command authority                                                                                                 |
| Cloudflare        | 1 named tunnel, 1 published route/CNAME for `yume.quangdung.dev`                                       | Existing DNS account; no paid Cloudflare plan or new domain purchase proposed                                                                           |
| GHCR              | 2 linked packages, API and web; retain current/previous release digests                                | No Azure Container Registry; anonymous pull visibility still to configure                                                                               |
| Existing services | Neon PostgreSQL and Mailjet                                                                            | Preserve accounts/data/credentials; existing plan limits and costs continue                                                                             |
| Cost controls     | Monthly budget alerts at $1, $5 and $10; spending limit On                                             | Configured at subscription scope to the signed-in owner; alerts are not a hard cap                                                                      |

No second VM, data disk, public load balancer, Bastion, NAT Gateway, Log Analytics,
ACR, managed PostgreSQL, paid monitoring or DevMind migration is included. Proposed
names and CIDRs are review inputs, not claims about existing resources.

## Subscription evidence and unresolved meters

The checkpoint's authenticated billing read found USD 100 remaining student credit,
USD 0 pending eligible charges and spending limit **On**, expiring December 15,
2027 at 09:58:40 UTC. Resource inventory was empty. These are dated observations;
credit is not a recurring monthly grant. Keep the spending limit On; do not convert
to PAYG or add a payment method.

The owner confirmed separate 750-hour rows for B1s, B2ats_v2 and B2pts_v2, all unused,
and a **2.2-unit** `Premium Page Blob / P6 Disks` row, ending December 15, 2027.
One continuously running VM consumes at most 744 hours in a calendar month, but
multiple VMs or overlapping replacements consume the relevant allowance together.
Do not combine the three SKU benefits into permission to provision more machines.

The public meters differ even though their prices match:

| Indonesia Central meter    | Meter ID                               | Retail rate   |
| -------------------------- | -------------------------------------- | ------------- |
| B2ats v2 Linux compute     | `ebe3876a-a001-5620-a05a-72d0e7162cba` | $0.0107/hour  |
| **Managed** P6 Premium SSD | `6932e920-fb51-58fa-b269-8512574e25bc` | $10.207/month |
| Premium **Page Blob** P6   | `4ccbebd6-54c4-5217-95d5-98846a66f819` | $10.207/month |
| E4 Standard SSD 32 GiB     | `6de44d82-d041-5cee-b032-ab98f69a70a2` | $2.40/month   |
| E4 operations              | `4f75930f-aae5-5e02-b1a5-17e492efb12d` | $0.002/10,000 |
| Standard IPv4              | `f754b9a4-0636-51fc-94fe-deb0a170e40b` | $0.005/hour   |

No authoritative subscription-specific mapping from the 2.2-unit Page Blob row to
the managed-P6 meter has been established. Do not substitute an unmanaged disk or
assume that matching names/prices establish coverage. Similarly, the owner's
1,500-hour `IP Address Hours` row does not establish Standard IPv4 eligibility.
Price it as paid until exact coverage is confirmed. The Free Services preview API
returned no rows; that does not negate the owner's Portal evidence. A Microsoft
billing confirmation or an explicitly approved bounded pilot with delayed usage
reconciliation is still needed. The initial P6/no-IP trial is approved; do not silently retain a paid configuration if benefit coverage fails.

Indonesia's location-level B2ats listing and unused quota support a candidate, not
a capacity promise. Zones 1 and 3 were restricted. India South Central is another
policy-allowed x64 candidate but its matching compute rate was not retrieved; do
not use Central India prices. Japan East ARM B2pts is a later option requiring
separate image/native dependency tests and approval. Do not silently select a paid
SKU if allocation fails.

## Scenarios

730 hours/month and 12 such months are used only for comparison. Network transfer,
backup storage/operations, taxes and external provider costs are excluded below.

| Scenario                                                               | Monthly baseline        | 12-month comparison             |
| ---------------------------------------------------------------------- | ----------------------- | ------------------------------- |
| Eligible compute + **verified** P6 benefit + functioning no-IP egress  | $0                      | $0 while benefits remain active |
| Eligible compute, P6 **not covered**, no-IP egress                     | $10.207                 | $122.48                         |
| Eligible compute, P6 not covered + paid IPv4                           | $13.857                 | $166.28                         |
| Eligible compute, separately approved E4 32 GiB fallback, no-IP egress | $2.40 + disk operations | $28.80 + operations             |
| Eligible compute, E4 fallback + paid IPv4                              | $6.05 + disk operations | $72.60 + operations             |
| No compute benefit, P6 + paid IPv4                                     | $21.668                 | $260.02                         |

The final row adds $7.811/month compute at the listed retail rate. It is a downside
estimate, not an approved paid configuration. E4 requires approval and checking
that the selected OS image fits 32 GiB; it cannot be assumed to be a simple shrink
of an already provisioned 64 GiB disk. P6 is preferred only after benefit verification
or explicit acceptance of its charge. Ordinary P6 I/O is included in tier pricing;
snapshots, added disks and optional bursting are separate and are not proposed.

For optional private Hot LRS Blob backups, the checkpoint quoted $0.018/GB-month,
$0.045/10,000 writes/lists and $0.0036/10,000 reads. A total **5 GB retained across
all backups**, plus 1,000 writes, 1,000 lists and 1,000 reads is approximately
$0.10/month. Five GB per archive over 14 days is much more stored data. Retention,
soft deletion, versions and failed cleanup can increase storage; apply and verify
the reviewed lifecycle policy. Blob backup storage is not a confirmed free row.

## Networking, registry and billing choices

New Azure subnets default to private under newer APIs; merely omitting a public IP
does not establish egress. Option A deliberately opts into a nonprivate subnet and
must be tested to package feeds, GHCR, Cloudflare, Neon and Mailjet. It has a changing,
implicit outbound identity. Option B provides explicit egress at a cost while NSG
keeps inbound closed. Tunnel use alone cannot solve either egress or lost-agent
recovery. No NAT Gateway is proposed. See Microsoft's [default outbound guidance](https://learn.microsoft.com/en-us/azure/virtual-network/ip-services/default-outbound-access).

The Portal lists 15 GB outbound benefit; Azure's public [bandwidth pricing](https://azure.microsoft.com/en-us/pricing/details/bandwidth/)
also describes a general first-100-GB Internet allowance. These are not additive
115 GB. Verify effective offer billing; budget excess Asia Internet egress at the
published $0.12/GB tier if applicable. Cloudflare is not Azure CDN for billing and
cache misses/API responses still generate origin egress. Cross-region services
and provider-side Neon usage must be measured separately.

Retain GHCR: [container storage/bandwidth is currently free](https://docs.github.com/en/billing/concepts/product-billing/github-packages),
and there is no extra Azure registry identity/service to operate. The owner's
31-day Standard ACR allowance does not offer a concrete simplicity advantage for
this GitHub-based pipeline. Actions minutes/artifacts remain subject to the
repository's plan; container pricing is not a promise about every GitHub product.

## Acceptance, stop and deletion

After any approved provisioning, record actual SKU, region, disk size/type, network
method, free-service usage, credit deductions, backup/diagnostic storage and all
resource IDs privately. Allow billing-report delay; check again after 24–48 hours
and at the first full bill. Stop if unexpected meters appear and obtain a new cost
decision. Suggested budget alerts cannot stop consumption or guarantee no overrun.

Guest shutdown is not Azure deallocation. Deallocation can stop compute charges
but disks, retained public IPs, snapshots and stored backups can continue billing.
Before deletion, preserve a verified database/file backup and required image
references. Delete the approved VM and its disk/NIC/NSG/IP/VNet and backup storage
only after reviewing resource ownership; remove tunnel/DNS, OIDC federation and
role assignments separately. Verify the residual inventory and delayed final
charges. Never delete the existing Neon database, Mailjet account or unrelated
resources as part of VM cleanup.

Schedule a renewal/migration/teardown decision well before the December 15, 2027
credit/benefit expiry; ongoing free hosting beyond that date is not promised.

## Risks requiring acceptance or resolution

- Managed-P6 and Standard-IP free-meter mapping remains unresolved.
- One 1 GiB burstable VM has no high availability; memory, CPU credits and latency
  to the existing US East Neon endpoint need actual VM measurements.
- No-IP egress and independent Serial Console recovery need configuration and drills.
- Off-VM backup storage/cost approval, restore validation and Neon recovery limits
  must be settled before production acceptance.
- Existing missing-avatar baseline and Northflank ephemeral files/auto-deploy need
  protection before merging and a verified single-writer cutover.
- GHCR visibility, Cloudflare routing/cache policy, GitHub environment enforcement,
  Azure RBAC/OIDC and live tunnel token operation are operator setup gates.
- Bootstrap, reboot, load and real VM rollback are not proved by local/CI tests.

Only the initial P6/no-IP one-VM trial is approved. If P6 is not covered, first
evaluate a cheaper Standard SSD (including a smaller image/disk where feasible).
If no-IP egress fails, investigate exact Standard IPv4 free coverage before asking
for a paid IP. The $6.05 and $13.857 scenarios are comparison figures, not accepted
plans. Paid backups, extra VMs, NAT Gateway, Bastion and other recurring services
still require separate approval. Check actual meters/credits when reporting arrives;
no current usage record is proof of zero future charges.
