# Returned selection email (Power Automate)

The app cannot send email itself. This flow emails the requestor the moment an approver returns a selection.

## Build it
1. make.powerapps.com > environment `3846f07d-f5bb-ef4e-8397-6cdb79d23b00` > **Solutions** > **WorkforcePlanner** > **New** > **Automation** > **Cloud flow** > **Automated**. Name: `WFP - Selection returned email`. Skip the trigger picker.
2. Trigger: **Microsoft Dataverse > When a row is added, modified or deleted**.
   - Change type: **Modified**
   - Table name: **Selection Approval Steps**
   - Scope: **Organization**
   - Select columns: `wfp_decision`
   - Filter rows: `wfp_decision eq 100000003`
3. Action: **Dataverse > Get a row by ID**. Table: **Hiring Actions**. Row ID: the step's hiring action lookup (dynamic content, Hiring action value).
4. Action: **Office 365 Outlook > Send an email (V2)**.
   - To: the step's **Supervisor email** (the requestor)
   - Subject: `Your selection for @{outputs('Get_hiring_action')?['body/wfp_actionid']} was returned`
   - Body: returned by (Decided by), approver group, the comment (Comment), then: "Open the Workforce Planner, Vacancies & Hiring tab. You can change the incentives, make a new selection, or cancel the announcement." plus the app link.
5. Save and turn on. Test by returning a selection in the app; the email should arrive within a minute.

Notes: the requestor's backup is not copied; add their email to Cc if you store it. Use your real column logical names if they differ (check the Selection Approval Steps table).
