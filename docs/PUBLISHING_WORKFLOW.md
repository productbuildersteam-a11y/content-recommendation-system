# Publishing workflow

Draft → Pending review → Approved → Scheduled → Published → Archived.

A reviewer must supply a remark for rejection. Rejected records can be edited and resubmitted. The publish permission also allows immediate publication from draft, pending review or approved. Canceling a schedule returns the item to approved. Archive a published record and explicitly restore it to draft before editing. Submitting or restoring clears review information. Deletion is soft and limited to draft, rejected and archived states.

Every transition writes history in the same transaction. Snapshots preserve body, metadata and taxonomy IDs and weights. Restore appends a new revision to a draft or rejected record. Published and scheduled records cannot be silently replaced. Restore may require resolving disabled taxonomy or changed rights.

The Express process polls every 15 seconds. Each pass selects up to 25 due records. A transaction locks the row and checks eligibility again before validating publication and writing status, history and audit data. A second instance skips an already published row. The worker uses database UTC time. Errors roll back, persist a failure summary and schedule another attempt with an increasing 30-second delay capped at one hour. Scheduling survives restarts. Correct source or taxonomy eligibility or cancel the schedule if errors persist. Redis is unnecessary.

Public eligibility requires published status, public visibility, no deletion, a nonfuture publication time and current source status and rights. Private publications remain internal. Changing source rights can immediately remove public access.