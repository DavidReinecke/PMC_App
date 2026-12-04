# Workforce Planner code app

The code app is a React and TypeScript project in `codeapp/`. It replaces the canvas app once code apps are enabled in your GCC environment. It reads and writes the same Dataverse tables as the canvas app, so nothing in the solution changes.

## What exists now

| Area | State |
| --- | --- |
| Org Chart (pyramid layout, click for direct reports, pan and zoom, collapse and expand) | Built |
| Tables of Organization (search, unit and status filters, position panel, fill, change or vacate an incumbent) | Built |
| Role-based access (same rules as the canvas app) | Built |
| PMC Requests (dashboard, submit, edit and resubmit, withdraw, clear, return) | Built, on sample data |
| Incumbents (request fill, change or vacate; apply or reject) | Built, on sample data |
| Vacancies & Hiring (stage, funding, route selection, entry on duty, detail marker) | Built, on sample data |
| Selection Approvals (3-step routing, approve or return with comment, earlier rounds) | Built, on sample data |
| Labor Estimate (step 5 pay plus area premium, by unit and position) | Built, on sample data |
| Role Assignments (assign, end, search) | Built, on sample data |
| Dataverse connection | Built. When hosted in Power Apps and `src/generated` is present, the app reads and writes Dataverse and shows a Test version banner. On a laptop it still runs on sample data |

## Run it on your computer

You need Node 20 or later.

```
cd codeapp
npm install
npm run dev
```

Open http://localhost:3000. A banner says "Sample data". The "Preview as" menu switches between a data administrator, an area fire chief, a PMC member, a supervisor and an employee so you can see what each role gets. Changes are held in memory and disappear when you reload.

## Connect it to your environment

1. Install the Power Platform CLI and sign in to the GCC environment that has the Workforce Planner solution:
   ```
   pac auth create --cloud UsGov
   pac env select --environment <environment URL or ID>
   ```
   Use `UsGovHigh` or `DoD` if that is your cloud.
2. From `codeapp/`, register the app:
   ```
   pac code init --displayName "Workforce Planner"
   ```
   This creates `power.config.json`. Commit it.
3. Add each table as a data source (one command per table):
   ```
   pac code add-data-source -a dataverse -t wfp_geographicarea
   pac code add-data-source -a dataverse -t wfp_unit
   pac code add-data-source -a dataverse -t wfp_position
   pac code add-data-source -a dataverse -t wfp_hiringaction
   pac code add-data-source -a dataverse -t wfp_selectionstep
   pac code add-data-source -a dataverse -t wfp_roleassignment
   pac code add-data-source -a dataverse -t wfp_detail
   pac code add-data-source -a dataverse -t wfp_hiringevent
   pac code add-data-source -a dataverse -t wfp_payrate
   pac code add-data-source -a dataverse -t wfp_laborsetting
   pac code add-data-source -a dataverse -t wfp_positionrequest
   pac code add-data-source -a dataverse -t wfp_incumbentupdate
   ```
   This writes typed services into `codeapp/src/generated/`. Commit that folder and tell Claude. The Dataverse provider in `src/data/` is written against those generated files, so it is the next piece to build.
4. Deploy:
   ```
   npm run build
   pac code push
   ```

## One new column

The "days vacant" badge needs a date column on Positions. Add a Date Only column named **Vacant since** (logical name `wfp_vacantsince`). The app sets it when a position becomes vacant and clears it when the position is filled.

## How the code is organised

- `src/data/provider.ts` is the one interface the screens use for data. `sampleProvider.ts` implements it with in-memory data. `dataverseProvider.ts` implements the same interface against the generated services, which it loads on demand.
- `src/data/access.ts` holds the role rules.
- `src/components/orgLayout.ts` is the org chart layout. A supervisor with more than six direct reports gets two columns with a line between them. Change `SPLIT` to move that cutoff.


## How the code is split

- `src/data/provider.ts` is the list of plain create, read and update operations. `sampleProvider.ts` implements it in memory. `dataverseProvider.ts` implements the same interface on Dataverse.
- `src/data/services.ts` holds every business rule (what Clear, Approve, Return, Apply and entry on duty do, final approver by grade, labor math). It only uses the provider interface, so rules behave the same on sample data and Dataverse.
- `src/screens/` has one file per tab. `src/ui/kit.tsx` has the shared form, modal and loading helpers.

Choices made without a canvas equivalent, worth reviewing: clearing an "Add position" request creates a vacant position with Pending funding and no supervisor; approving or returning a selection is limited to the step's group (or a data administrator); entry on duty now asks for the candidate's sign-in email so the person can see their position.

## Test version notes

- The first person to open the app before any Role Assignment rows exist acts as a setup administrator and should add themselves (Data administrator, all areas) on the Role Assignments tab. After one active row exists, access follows the roles.
- Dataverse security still decides who can read and write each table. Give testers a security role with Create, Read and Write on the `wfp_` tables (Hiring Event: Create and Read only).
- There is no series column in Dataverse, so the Series line is hidden in the position panel.
- Grade is stored in Full performance grade (`wfp_topgrade`). The Grade range text column is filled with, for example, GS-12 when a position is created from a request.
- Publish loop from `codeapp`: `npm.cmd run build`, then `pa.cmd app push --solution-id <GUID>`.

## Geographic areas

A data administrator for all areas manages the areas on the **Areas** tab:

1. **Add an area** with its name and a 2 to 4 letter code (for example Great Basin, GB). The code starts its org codes and position numbers.
2. Open **Units** on the area to add its units, each with a unit code (for example YR). New position numbers use `<area code>-<unit code>-<number>`.
3. Assign roles for the area on the Role Assignments tab. The area is picked by name.
4. **Turn off** an area to hide it from every list and picker. Its data is kept and returns when you turn it on.

Run `add-columns.txt` once to add the Enabled column. Until then every area counts as available.

## Roles

- **GW11+ approver** approves selections and vacancy announcements (clearing a PMC request) for grade 11 and above.
- **GS/GW 10- approver** does the same for grade 10 and below.
- **PMC member** sees every request and can add comments, but cannot clear, return or approve anything.
- Data administrators can approve at any grade. Budget approves funding as before.
- Existing Dataverse choice values are kept: Area fire chief and Deputy chief read as GW11+ approver, and Assistant Chief Operations and Support Services read as GS/GW 10- approver. No data migration is needed.

## Requestors, backups and selection approvals

- Everyone who signs in can submit a PMC request. There is no supervisor role.
- The person who submitted a request (the requestor), or the backup they name, is the only one who can move its hiring action forward (stages, routing a selection, entry on duty) and make the first approval step, shown as "Requestor". Data administrators can do all of it for any request.
- On a request, the requestor or a data administrator can **Reassign request** to someone else or **Add / Change / Remove backup**. This is for when a requestor moves to another position.
- A hiring action's owner is the latest approved request for the same position. A hiring action with no matching request can only be worked by a data administrator.
- Selection approvals are now under the **PMC** tab (Requests | Selection approvals). There is no separate tab.
- Only data administrators and the two approver roles can record details or submit incumbent updates.
- **New Dataverse columns** on the Position Requests table, both single line of text: `Backup name` (`wfp_backupname`) and `Backup email` (`wfp_backupemail`). Everything else works before they exist; only adding a backup needs them.

## Roster import and Employee Common Ids

- Every person on the Table of Organization has an **Employee Common Id**. It is entered when a data administrator or approver fills a position (drawer, or approving an incumbent update) and it is required there. A new hire entering on duty through the hiring flow can be filled without one; the next roster import finds them by work email and proposes the id.
- The **Roster Import** tab (data administrators only) takes the weekly roster workbook (.xlsx). It is read in the browser. Only rows whose Org starts with `WF` plus the area code (for example `WFNR`) are used. Pay, retirement and other personal columns are never read or saved.
- The import shows four groups and applies only what is ticked or completed:
  1. **Updates** for people already matched by Employee Common Id: name changes, their current pay plan and grade (stored as the person's *current grade*, separate from the position's full performance grade, so costs and approver routing do not change), and the work email. When the id matches, the roster email replaces the one on the TO.
  2. **People on the TO without an id**: matches by work email (pre-ticked) or by name only (not ticked), or type the id yourself. The roster email replaces the TO email only after the data administrator ticks the match, and the row says what will change.
  3. **On the roster but not on the TO**: for each person, first choose an existing position: a vacant one, or a filled one that only lacks an Employee Common Id (the person replaces the name on it). Or add a new position (title, unit, pay plan and grade, employment type). Or choose "Don't add" for someone listed by mistake. All but "Don't add" need a reports-to. Unfinished and ignored people show up again in the next import. The unit for each roster Org is suggested from a saved Org code, then from the Org description, and the match is saved on the unit when "Remember" is ticked.
  4. **On the TO but not on the roster**: tick "Remove incumbent" for the ones who left, which removes the person and shows the position as vacant. Nothing is vacated automatically. "Tick all" and "Clear all" are provided. People on the TO without an id who have no roster match (section 2) get the same choice on their own row. A position you are vacating can also be given to a person from section 3 in the same import.
  Every position row shows its Type (Full time, Career seasonal or Seasonal). Roster people show the roster tenure (Permanent, Temporary, Term) and supervisory status.
- **New Dataverse columns:** Positions: `Employee Common Id` (`wfp_employeecommonid`, text) , `Current grade` (`wfp_currentgrade`, text) and `Top position` (`wfp_istop`, Yes/No, default No). Units: `Roster org codes` (`wfp_rosterorgcodes`, text, length 400; holds Org codes separated by spaces). Position Requests: `Backup name` (`wfp_backupname`, text) and `Backup email` (`wfp_backupemail`, text). Easiest: run `tools/add-columns.txt` (Web API script, safe to repeat). Or import `dataverse/WorkforcePlanner_RosterColumns_1.0.0.30.zip` (source in `tools/gen`, rebuilt with `ONLY=... VERSION=1.0.0.30 python3 gen_xml.py` then `python3 pack.py`), or add the six columns by hand.
- The app now depends on `read-excel-file`. The updater runs `npm install` when `package.json` changes.

## Acting as a role

Anyone with at least one role assignment gets an "Acting as" dropdown in the header. It lists each of their roles plus "Requestor (everyone)", which shows exactly what a user with no role sees and can do. It opens on their highest role. Choosing one limits the screens and actions to what that role allows. Users with no assigned role do not see it.

## Reporting lines

On Tables of Organization every position shows who it reports to. Data administrators can change it: click Change on a row, or tick several rows and move them together. Loops are refused (a position cannot report to itself or to anyone below it). Choose "Top position" to clear the supervisor. The Org Chart follows these changes.


## Loading screen

Whenever the app is waiting on Dataverse, reading a roster file, or connecting, a full-screen cover shows the NR Tech Team badge with a spinning ring and "Working, please wait…". It appears only after about 0.35 seconds, so quick actions never flash it, and stays at least 0.6 seconds once shown. It blocks clicks so nothing is submitted twice. Every provider call is counted automatically (`src/ui/busy.ts`, `trackProvider`), so new screens get it without extra code. Image: `src/assets/loading.png`.


## After you apply a roster import

The screen stays on the roster you loaded and refreshes itself. The whole app is reloaded, then the positions are read back from Dataverse and every change is checked (Employee Common Id, name, email, current grade, vacant status). A green banner says all changes were confirmed. If any did not save, the banner lists them, which is how a missing Dataverse column shows up. Below it, "Left to clean up" lists what remains, with a Go there button for each: updates not applied, positions still without an id (and how many have no roster match), roster people not yet on the TO, people ignored this session, and people on the TO who are not on the roster. People you chose "Don't add" for stay ignored until you load another file.


## Reporting lines: top and unassigned

A position can report to another position, be marked a **Top position** (reports to no one, for example the Area Fire Chief), or be **Unassigned**. Unassigned is the default for a new position, a position added by an approved request, and a roster person added without choosing who they report to. It is never assumed to be a top position.

- **Org chart:** only positions that can be reached from a Top position are drawn. Positions that are unassigned, or report to a position that is, are left off, and a note above the chart says how many, with a Show them button.
- **Tables of Organization:** the Reports to column shows an amber Unassigned tag. A "Reports to" filter lists Unassigned positions (with a count) or Top positions. The Position panel and the Change picker (row, bulk and panel) offer "Unassigned" and "Top position" above the position list.
- **Roster import:** choosing who a new roster person reports to is optional. Leaving it blank keeps them Unassigned.
- **After updating:** existing positions with no supervisor become Unassigned because the app cannot tell them from real top positions. Mark the true top (for example the Area Fire Chief) as Top position once. The Unassigned filter shows what to fix.
- **Dataverse:** needs the `Top position` (`wfp_istop`) Yes/No column on Positions. Before it exists, Unassigned still works, but a Top position cannot be saved.


## Requestors making a selection

In **Vacancies & Hiring**, a requestor (or their backup) opens their hiring action and uses the **Make your selection** panel at the top. It is available once the stage is Certificate issued or Interviews (earlier stages show a hint and the Stage control). Routing for approval requires:

- the selected candidate and grade and step,
- the **duty location** (city, state; earlier locations are suggested), and
- **hiring incentives promised**: choose "None promised", or "Yes, list them" and describe everything promised (relocation, recruitment or retention incentive, student loan repayment, a pay setting above Step 1, and so on). Approvers approve only what is listed.

Approvers see the duty location and incentives at the top of each selection under PMC, Selection approvals. The action's stage bar shows where it is in the process. The list has a **My requests** switch (the default for requestors who own something), a Requestor column, a "Your selection" tag, and a banner when one of your actions is ready.

New Dataverse columns on Hiring Actions (both single line of text): `Duty location` (`wfp_dutylocation`, 120) and `Hiring incentives promised` (`wfp_incentives`, 1000). They are included in `tools/add-columns.txt` and `dataverse/WorkforcePlanner_RosterColumns_1.0.0.30.zip`. A selection cannot be routed until they exist.


## Custom titles

Each position has its OPM position title (`Title`) and an optional **custom title** (`wfp_customtitle`, text 120). The custom title belongs to the position, not the person, so it stays when the incumbent changes or the position is vacant. Everywhere a title is shown (org chart, Tables of Organization, position panel, pickers, Vacancies, approvals) the custom title is shown when there is one, and the OPM title only when there is not. Where both exist, the OPM title appears as small text beneath, and as a tooltip on the org chart. Data administrators set or clear it with **Custom title** / **Edit title** in the Tables of Organization or the position panel. Clearing it, or typing the OPM title itself, goes back to the OPM title. The Title filter and search use the custom title and also match the OPM title in search.

## Add position requests say who the position reports to

An Add position request now requires **Who will this position report to?** (a position, chosen with the search picker). The approver sees it under "Will report to" in the request. When the request is approved the new position is created reporting to that position. If that position no longer exists, the new position is left Unassigned. The id is stored in a text column on Position Requests: `Will report to` (`wfp_reportstoposition`, text 40).

All new columns are created by `tools/add-columns.txt`: Positions `Custom title` and `Top position`; Hiring Actions `Duty location` and `Hiring incentives promised`; Position Requests `Will report to`.

## HR role, returned selections, cancel, notes, entry on duty
- New **HR** role (Roles screen). Data administrators keep the same abilities. Only HR and data administrators can change the stage, add notes and set Entry on duty. The stage still moves automatically to Selection approval on submit, to Selection approved when everyone approves, and back to Interviews when returned.
- Requestors submit their selection once HR sets Certificate issued or Interviews. HR notes show to the requestor on the action under Notes (stored one per line in `wfp_hiringnotes`).
- When a selection is returned the requestor sees the approver, comment and three options: change the incentives, make a new selection, or cancel the announcement. Cancel needs a reason, sets the stage to **Cancelled** and frees the position.
- Email on return: see `docs/ReturnedEmailFlow.md`.
- Dataverse needs: column `wfp_hiringnotes`, stage choice `Cancelled` (100000009), role choice `HR` (100000007). `tools/add-columns.txt` adds all three (run with `-Check` first).

## Org codes and the tiered org chart
- `src/data/orgCodes.ts` holds the Northern Rockies org codes and what each rolls up to (from WFS_NR_Org_codes.xlsx). Edit that list to change the structure.
- Each position has an **Org code** (column `wfp_orgcode`). The roster import writes the roster Org column to it for every matched, filled or added position. A data administrator can also set it from the position drawer. Vacant positions keep the code they had; set the rest by hand.
- The Tables of Organization show the org code beside the unit name (hover for the org name) and the search box finds codes and org names.
- The org chart dropdown has **Units** and **Org codes and sub units**. Picking an org shows every position in it and in the orgs under it.
- The chart is strictly top down: every reporting level is one tier, shaded and labeled, and a supervisor's direct reports always sit in one row.
- Dataverse needs the `wfp_orgcode` column on Position. `tools/add-columns.txt` adds it.
- Roster import lists an **Org code** change for anyone whose roster Org differs from the position's saved code (including positions with none), so it is applied with the other updates.
- To keep the chart narrow, a supervisor with more than five leaf reports (no reports of their own) gets them in a three-column grid, one tier per grid row. Everyone else stays in one row per tier.

## Recruitment and onboarding
- The Vacancies & Hiring tab has two views. **Recruitment (before selection)** shows Cleared to advertise through Selection approval. **Onboarding (after selection)** shows approved selections: Selection approved, Final offer letter sent, Offer accepted, EOD date set.
- Only HR (and data administrators) change stages. After approval, HR picks Final offer letter sent or Offer accepted, and enters the entry on duty date, which sets the stage to EOD date set. On or after that date HR enters the candidate's sign-in email and puts them on the position. The old Offer stage (value 100000008) is now labeled EOD date set; the new stages are values 100000010 and 100000011. `tools/add-columns.txt` renames and adds them.
- Email flows: see `docs/ApprovalEmailFlows.md` (flows 3 and 4).

## Selection approval steps
A submitted selection has two steps: the requestor (marked Approved automatically when they submit, so they never approve their own selection) and the final approver for the grade (GW11+ approver or GS/GW 10- approver), who is Pending. There is no Budget step. Selections routed before this change keep their three steps and finish as before.
- Fully approved selections leave the PMC tab's Selection approvals list and appear under Onboarding on the Vacancies & Hiring tab. Returned selections stay visible.

## Incumbent change requests
- Anyone can ask for an incumbent change: the position drawer has **Request an incumbent change** (it opens the Incumbents tab with the position filled in), or use **Request an update** on the Incumbents tab. Requestors see only their own requests. Only data administrators see all requests and can apply or reject them (the data administrator enters the new person's Employee Common Id to apply).
- Emails: `WFP - Incumbent update requested` (to the data administrators) and `WFP - Incumbent update decided` (to the requestor), created by `tools/create-flows.txt`.

## PMC history
Requests and selection approvals each have **Open** and **History** views. Open holds only what is still waiting on the PMC or an approver. Approved, returned, withdrawn and cancelled items move to History, which has search, an outcome filter and a date range (and Only mine for requests).

## Removing vacant positions
- A data administrator can remove a position that is no longer wanted: open a **vacant** position (org chart or Table of Organization) and choose **Remove position**. It disappears from the org chart, the Table of Organization, the vacancy lists and the roster import's vacant matches. There is no restore; add a new position if it is needed again.
- The row is not deleted. It is marked removed (Dataverse column `wfp_removed`, Yes/No on Positions) so hiring and request history stays intact. Dataverse would refuse a real delete anyway once other rows point to the position.
- Removal is refused, with the reason, when the position is filled, still has positions reporting to it, has a hiring action in progress (anything except Cancelled), has a PMC request waiting, has a pending incumbent change request, or has a detail.
- Position numbers are never reused: the roster import numbers new positions after the highest P-number, removed ones included.
- Dataverse needs the `wfp_removed` column. `tools/add-columns.txt` adds it (safe to repeat). Before it exists the app still loads, but Remove shows the missing-column message.

## Hiring incentives are for approvers only
Incentives are entered with the selection and shown to approvers on the Approvals tab and in the approval email. Once a selection is approved they are not shown on the Onboarding view or in its action details. Only the requestor routing the selection (and approvers) see them.

## Marking onboarding complete
- HR (and data administrators) open an action at **EOD date set** on the Onboarding view and choose **Mark onboarding complete**. The stage becomes **Onboarding complete** and the person leaves the active list.
- The Onboarding view has **Onboarding** and **History** buttons. History holds every completed action, with the same search, stage and My requests / All filters, and opening one shows its details.
- Dataverse needs the new Stage choice `Onboarding complete` (100000012). `tools/add-columns.txt` adds it. Re-run `tools/create-flows.txt` once so the hiring-stage email names it. The old "Show people already on duty" tick box is gone: on-duty people stay in the active list until HR completes them.

## Detail and non-competitive reassignment requests
- On the PMC Requests tab, **New request** now offers four types: Advertise vacancy, Add position, **Fill with detailer** and **Non-competitive reassignment**. **Fill with detailer** can be raised for any position, vacant or occupied. **Non-competitive reassignment** picks a vacant position. Both require the **name and email address** of the person to detail or reassign.
- Only **Add position** asks for a funding source. Existing positions already have theirs. These two types also skip the hiring priority.
- They go through the same PMC review (Open / History, return, comment, the grade-based approver). Approving one records the decision and logs it. It does not open a hiring action, because nothing is advertised.
- Dataverse needs two Request type choices (`Fill with detailer` 100000002, `Non-competitive reassignment` 100000003) and two Position Request text columns, `wfp_personname` and `wfp_personemail`. `tools/add-columns.txt` adds them.
- The "approved, submit in HRSD" email (flow 4) only fires for Advertise vacancy requests. Submitted and returned emails cover all types.

## Detail and reassignment tracking, and role-scoped actions
- Approving a **Fill with detailer** or **Non-competitive reassignment** request opens a hiring action already at **Selection approved**, with the person as selectee. It appears under Onboarding on the Vacancies & Hiring tab (tagged with the request type) so HR can track the paperwork and entry on duty date. The requestor gets the HRSD email (flow 4). Approval is refused if the position already has a hiring action in progress.
- When HR enters the person on duty, the sign-in email is filled in from the request.
- **Acting as a role shows only that role's actions.** Requestor actions (new request, edit, withdraw, backup, reassign, moving your own hiring action, requesting an incumbent change) are available only when acting as **Requestor**. Acting as an approver, PMC member, Budget or HR shows only that role's actions. Data administrators keep every action.

## What happens when a new position is approved
Approving an **Add position** request does three things at once, and the app now says so:
1. The position is added to the Table of Organization (and org chart) in the unit the requestor chose, as **Vacant**, reporting to the position they named, with funding status **Pending**.
2. A hiring action is opened for it at **Cleared to advertise** on Vacancies & Hiring.
3. The requestor is emailed (flow 4) that it was approved and to submit the request in HRSD.
The approver sees this summary after approving, the request details say what approving does before the decision, and an approved request shows the position it created.
After approving an Add position request the app goes straight to the Table of Organization with the new position open. The position gets the next P-number in sequence (the same numbering the roster import uses) and the app checks that it can read the position back before it marks the request approved.



## Position numbers for new positions

A position added by an approved request (or created by a roster import) is numbered `<area code>-<unit code>-<number>`, for example `NR-YR-152`. The area code comes from the Geographic area's Code, the unit code from the unit's Unit code (if a unit has none, it is read from the numbers its positions already use). The number is one more than the highest in that unit, counting removed positions so a number is never reused, and has at least 3 digits. Only if the area or unit code cannot be found does the app fall back to `P-0001` style numbers.

## Adding a position is separate from advertising it

Approving an Add position request only adds a vacant position to the Table of Organization (funding status Pending). It does not open a hiring action. When the position is ready to fill, the requestor submits a separate Advertise vacancy request. The requestor can tick "Funding is not approved yet" on an Add position request instead of entering Preparedness and Fuels percentages, and the position is still added.

## Funding status

An occupied position always shows funding Approved, since that money is already being spent. For a vacant position, Budget and data administrators can change the funding status in the position drawer on the Tables of Organization tab (and on Vacancies & Hiring).

## Geographic areas and who sees what

- A role assigned to one geographic area shows only that area. The person opens in that area and gets no area picker.
- A role assigned to all areas shows every area, with an area picker in the header. Roles apply only in the area being viewed, so a person with a role for one area and no role in another acts as an ordinary requestor there.
- The **Viewer** role is read only. Give it for all areas to people who need organizational awareness. It adds no actions of its own. The person can still switch to Requestor to raise a request.
- People with no role at all can look at any area, since anyone may raise a request.
- This is enforced in the app, not in Dataverse. All geographic areas share the same tables because there is no sensitive data.
- Run `add-columns.txt` once to add the Viewer option to the Role choice.

## Roles and imports by area

- A data administrator for one area assigns roles only in that area, imports only that area's roster, and manages only that area's units (the **Units** tab: add a unit, rename it or change its code).
- A data administrator for all areas assigns roles in any area or for all areas, and must choose which area a roster import is for before the import starts.

## Approvals and update history on a hiring action

Open a hiring action on Vacancies & Hiring. Right under the requestor, **Approvals** shows who on the PMC approved or returned the request (with their comment and the date) and each selection approval step: who approved or returned it, when, and any comment, plus the steps still waiting. Below it, **Update history** lists every change recorded for the action and its request, newest first, with the time, who made it and any note. History starts from the version that added it. Changes made before then may be missing.

## Selected person on the Table of Organization

From the day a selection is approved until HR marks onboarding complete, the Incumbent column and the position drawer show the selected person and their entry on duty date, for example "Selected: Jordan Ellis · EOD Dec 24, 2026" ("EOD date not set" until HR sets it). Until the EOD date arrives the position keeps its current occupant (a detailer, for example). The person becomes the incumbent when the entry on duty is recorded, and the Selected line disappears when HR marks onboarding complete.

## Org chart layout

Everyone at the same reporting depth sits in the same tier. When a supervisor has more than five direct reports without reports of their own, those positions are stacked in rows (three per row) inside that tier, and the tier grows taller to hold them. Connector lines run in the lanes between columns, so a line never passes through a position box.
