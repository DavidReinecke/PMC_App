# Approver notification emails (Power Automate)

Two flows. The app cannot send email itself, so these watch Dataverse and send the mail.

1. **Selection waiting on an approver** (emails whoever's turn it is, at every step)
2. **New PMC request submitted** (emails the PMC members)

Both go in the WorkforcePlanner solution so they travel with the app. Build them in `make.powerapps.com`, environment `3846f07d-f5bb-ef4e-8397-6cdb79d23b00`, **Solutions > WorkforcePlanner > New > Automation > Cloud flow > Automated**. Skip the trigger picker and add the trigger yourself.

## Before you start: check two things
- **Choice numbers.** The filters below use the numbers the app expects (100000000 and up, in the order of the choice list). In the solution, open each table > column and check the numbers match: Selection Approval Steps `Approver group` and `Decision`, Role Assignments `Role`, Position Requests `Request status`. If any differ, use yours and tell me.
  - Decision: Waiting 100000000, **Pending 100000001**, Approved 100000002, Returned 100000003
  - Approver group: Supervisor 100000000, Budget 100000001, GS/GW 10- approver 100000002 and 100000003, GW11+ approver 100000004
  - Role: Budget 100000000, GW11+ approver 100000001 and 100000002, GS/GW 10- approver 100000003 and 100000004, **PMC member 100000005**, Data administrator 100000006, HR 100000007
  - Request status: **Submitted 100000000**
- **App link.** Get it from make.powerapps.com > Apps > Workforce Planner > Details > Web link, or Play and copy the address. You paste it into both emails.

## Flow 1: Selection waiting on an approver
Name: `WFP - Selection waiting on approver`

The app sets a step to **Pending** when it is that group's turn: step 1 when the requestor submits, and each next step as the one before it is approved. Triggering on Pending covers all of them, including a resubmission after a return.

1. **Trigger:** Microsoft Dataverse > *When a row is added, modified or deleted*
   - Change type: **Added or Modified**
   - Table name: **Selection Approval Steps**
   - Scope: **Organization**
   - Select columns: `wfp_decision`
   - Filter rows: `wfp_decision eq 100000001`
2. **Get a row by ID** (Dataverse). Rename the action `Get hiring action`. Table: **Hiring Actions**. Row ID: the trigger's hiring action (dynamic content *Hiring Action (Value)*, field `_wfp_hiringaction_value`).
3. **Compose**, rename `Role filter`. Use an expression:
   ```
   if(equals(triggerOutputs()?['body/wfp_approvergroup'],100000001),'wfp_role eq 100000000',if(equals(triggerOutputs()?['body/wfp_approvergroup'],100000004),'(wfp_role eq 100000001 or wfp_role eq 100000002)','(wfp_role eq 100000003 or wfp_role eq 100000004)'))
   ```
4. **Condition**: `triggerOutputs()?['body/wfp_approvergroup']` **is equal to** `100000000` (Supervisor).
   - **Yes:** *Initialize variable* is not allowed inside a condition, so first add **Initialize variable** `To`, type String, empty, ABOVE the condition. In Yes: **Set variable** `To` = `triggerOutputs()?['body/wfp_supervisoremail']`.
   - **No:**
     1. **List rows** (Dataverse), rename `Find approvers`. Table: **Role Assignments**. Filter rows:
        ```
        wfp_status eq 100000000 and (wfp_allareas eq true or _wfp_geographicarea_value eq @{triggerOutputs()?['body/_wfp_geographicarea_value']}) and @{outputs('Role_filter')}
        ```
        (`wfp_status eq 100000000` is Active.)
     2. **Select**: From `outputs('Find_approvers')?['body/value']`, Map (text mode) `item()?['wfp_useremail']`.
     3. **Set variable** `To` = `join(body('Select'),';')`.
5. **Condition**: `length(variables('To'))` **is greater than** `0`.
   - **No:** *Send an email (V2)* to you (the flow owner), subject `WFP: no approver found for @{outputs('Get_hiring_action')?['body/wfp_name']}`, body saying which group had nobody assigned. This catches an empty Role Assignments list.
   - **Yes:** **Office 365 Outlook > Send an email (V2)**
     - To: `variables('To')`
     - Subject: `Selection waiting for your approval: @{outputs('Get_hiring_action')?['body/wfp_name']}`
     - Body:
       ```
       A selection is waiting for your approval.

       Position: @{triggerOutputs()?['body/wfp_positiontext']}
       Hiring action: @{outputs('Get_hiring_action')?['body/wfp_name']}
       Selected: @{outputs('Get_hiring_action')?['body/wfp_candidate']} (@{outputs('Get_hiring_action')?['body/wfp_proposedgrade']})
       Duty location: @{outputs('Get_hiring_action')?['body/wfp_dutylocation']}
       Hiring incentives promised: @{outputs('Get_hiring_action')?['body/wfp_incentives']}

       Open the Workforce Planner and go to the Approvals tab to approve or return it:
       PASTE THE APP LINK HERE
       ```
6. Save, turn on.

Notes
- The Supervisor step goes to the supervisor address stored on the step. Budget, GW11+ and GS/GW 10- go to everyone with that **Active** role in the area (or all areas).
- If you want it to come from a shared mailbox, use **Send an email from a shared mailbox (V2)** instead.

## Flow 2: New PMC request submitted
Name: `WFP - PMC request submitted`

The app sets the request status to **Submitted** when it is created, and again when a returned request is edited and resubmitted.

1. **Trigger:** Dataverse > *When a row is added, modified or deleted*
   - Change type: **Added or Modified**
   - Table name: **Position Requests**
   - Scope: **Organization**
   - Select columns: `wfp_requeststatus`
   - Filter rows: `wfp_requeststatus eq 100000000`
2. **List rows**, rename `Find PMC members`. Table: **Role Assignments**. Filter rows:
   ```
   wfp_status eq 100000000 and wfp_role eq 100000005 and (wfp_allareas eq true or _wfp_geographicarea_value eq @{triggerOutputs()?['body/_wfp_geographicarea_value']})
   ```
3. **Condition**: `length(outputs('Find_PMC_members')?['body/value'])` **is greater than** `0`. If not, end the flow (or email yourself as in flow 1).
4. **Select**: From `outputs('Find_PMC_members')?['body/value']`, Map `item()?['wfp_useremail']`.
5. **Send an email (V2)**
   - To: `join(body('Select'),';')`
   - Subject: `New PMC request for review: @{triggerOutputs()?['body/wfp_name']}`
   - Body:
     ```
     A position request needs PMC review.

     Request: @{triggerOutputs()?['body/wfp_name']}
     Title: @{triggerOutputs()?['body/wfp_proposedtitle']}
     Requested by: @{triggerOutputs()?['body/wfp_requestedby']}
     Priority: @{triggerOutputs()?['body/wfp_priority@OData.Community.Display.V1.FormattedValue']}
     Funding source: @{triggerOutputs()?['body/wfp_fundingsource']}
     Justification: @{triggerOutputs()?['body/wfp_justification']}

     Open the Workforce Planner and go to the PMC tab:
     PASTE THE APP LINK HERE
     ```
6. Save, turn on.

Notes
- Editing a request that is still Submitted resends the status, so PMC members get the email again. Tell requestors to edit only when something changed.
- A requestor who is also a PMC member still gets the email.

## Test
1. Submit a test PMC request in the app: PMC members get flow 2's email within a minute.
2. Route a test selection for approval: the supervisor gets flow 1's email. Approve step 1 and the next group gets one.
3. In make.powerapps.com > the flow > **Run history**, a failed run shows which step broke. A wrong column name or choice number is the usual cause; send me the error text.

## Flows 3 and 4 (created by `tools/create-flows.txt`)
- **WFP - Hiring stage changed:** emails the requestor (and their backup) whenever a hiring action's stage changes, except when it moves to Selection approval (they just submitted it). It covers HR stage changes, an approver returning a selection (the stage goes back to Interviews), final approval, and EOD date set. It finds the requestor from the cleared request for the position. The body includes the HR notes.
- **WFP - Advertise request approved:** emails the requestor (and backup) when the PMC clears an *Advertise vacancy* request, telling them to submit it in HRSD, with an optional HRSD link.
Both use the same two connection references as flows 1 and 2.

Note: selections now go straight to the grade's approver (no requestor approval step and no Budget step), so flow 1 emails that approver. Its Budget branch only applies to older selections that still have a Budget step.

Flows 4 and 5 (PMC decisions) carry the PMC's notes, who decided, and the requestor's justification and funding source. Flow 5 (**WFP - PMC request returned**) emails the requestor and backup when the PMC returns a request.

## Flow 4 now covers detail and reassignment requests
`WFP - Advertise request approved` also fires when the PMC approves a **Fill with detailer** or **Non-competitive reassignment** request. The email names the position and the person (name and email) and tells the requestor to submit it in HRSD. HR then tracks it on the Vacancies & Hiring tab, because approval opens a hiring action at Selection approved.

## Flow 8: entry on duty today
`WFP - Entry on duty today` runs every morning at 7:00 Mountain time. It finds hiring actions at **EOD date set** whose entry on duty date is today and emails the data administrators for that area (or all-area administrators): the selectee, position, hiring action and duty location, with a reminder to make any app updates. If no data administrator has an email address in Role Assignments, the person who ran the script gets the alert instead. Re-run `tools/create-flows.txt` to create or update it, then turn it on.

## Approve or reject from the email (flows 1 and 2)
- **Selection approvals (flow 1)** and **PMC requests (flow 2)** now send a Microsoft Approvals email with **Approve** and **Reject** buttons and a comment box. Whoever answers first decides. The app and the email do the same thing, so approvers can use either.
- Flow 1 goes to the approver group whose step is pending (the grade approver for a selection). Flow 2 goes to the approvers for the request's grade (GW11+ for grade 11 and up, otherwise GS/GW 10-). Other PMC members get an information email.
- **Approve on a selection:** the step is marked Approved with the comment, the next step becomes Pending (and its approvers get their email), or the action moves to Selection approved when it was the last step. **Reject:** the step is Returned and the action goes back to Interviews. The requestor emails (flows 3 and 5) fire as before.
- **Approve on a request:** opens the hiring action (Cleared to advertise, or Selection approved for a detail or reassignment), creates the position first for Add position, and marks the request Approved with the comment. **Reject:** marks it Returned with the comment. The requestor emails (flows 4 and 5) fire as before. The priority the requestor chose is used; change it in the app if needed.
- If the item was already decided in the app, an answer to the email changes nothing.
- A rejection with no comment is saved as "Returned from the approval email with no comment."
- The flows need a third connection, **Approvals**, picked when you open each flow in Power Automate. The email-answered decisions are saved under the connection owner, and the approver's name is recorded from their response.
- These flows do not write the app's history log lines (Approvals, Stage change) the way the app does.


When a **Fill with detailer** or **Non-competitive reassignment** request is approved, the email to the requestor also lists what to include with the HRSD submission: the selectee's resume, most recent SF-50, most recent EPAP and a Statement of Specialized Experience.
