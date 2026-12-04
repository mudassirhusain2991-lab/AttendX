STUDENT DATABASE MANAGEMENT SYSTEM  (connected to a cloud PostgreSQL database)
==============================================================================

STEP 1 - Install Node.js (one time, 2 minutes)
  Go to https://nodejs.org , download the "LTS" version, install it (click Next, Next, Finish).

STEP 2 - Create your free cloud database (one time, 3 minutes)
  1. Go to https://neon.tech and sign up (free, no card). Create a project (any name).
  2. On the project page click the "Connect" button and COPY the connection string.
     It looks like:  postgresql://user:password@ep-something.aws.neon.tech/neondb?sslmode=require
  (Neon is PostgreSQL hosted on AWS. For AWS RDS / Google Cloud SQL see the bottom of this file.)

STEP 3 - Run the application
  1. Double-click  start.bat
     First time only: it installs the needed files (wait ~1 minute). A black window stays open - leave it open.
  2. Your browser opens the app. Paste the connection string and click "Connect & save".
  3. Done. The table is created in the cloud and 10 demo students are added automatically.
  Next time: just double-click start.bat (it remembers the connection).

DEMO FOR YOUR FACULTY (about 3 minutes)
  1. Dashboard  - shows total students and department chart (data read live from the cloud).
  2. Students   - click "+ Add student", fill the form, Save. It appears in the table.
  3. Search     - type a name, roll number or department.
  4. Edit       - click Edit on any row, change a detail, Save.
  5. Delete     - click Delete, confirm.
  6. PROOF IT IS CLOUD: open the Neon website -> your project -> "Tables" (or "SQL Editor" and run
     select * from students;)  - the same records are there. Refresh it after adding/deleting.
  7. Database page - shows server name, database name and connection status.

USING AWS RDS OR GOOGLE CLOUD SQL INSTEAD (same app, nothing to change)
  AWS RDS:  Create database -> PostgreSQL -> Free tier. Set "Public access = Yes".
            In the database's Security Group add an inbound rule: PostgreSQL, port 5432, Source = My IP.
            Connection string:  postgresql://USERNAME:PASSWORD@ENDPOINT:5432/postgres
  Cloud SQL: Create PostgreSQL instance -> Connections -> add your public IP under "Authorized networks".
            Connection string:  postgresql://USER:PASSWORD@PUBLIC_IP:5432/postgres
  Then open the app -> Database page -> Change connection -> paste it.
  (If your password has symbols like @ or #, use letters and numbers only to avoid problems.)

PROBLEMS?
  "Node.js is not installed"      -> do Step 1, then double-click start.bat again.
  "Can't reach the database"      -> check internet; for RDS/Cloud SQL check the public access / IP rule.
  "Wrong username or password"    -> copy the connection string again from the cloud dashboard.
  "port is busy"                  -> the app is already open in another black window; close it.
  To stop the app: close the black window.


==============================================================================
ATTENDANCE MODULE (added)
==============================================================================
HOW TO RUN (same as before)
  Double-click start.bat. The first start after this update creates the new table "attendance" automatically
  (the "students" table and all student records are not touched). You can also run migrations/001_attendance.sql
  yourself in the Supabase SQL Editor - it is safe to run more than once.

HOW TO MARK ATTENDANCE
  1. Click "Attendance" in the menu (tab "Mark attendance").
  2. Choose the date (calendar). Optionally pick a branch or search a student.
  3. For each student choose Present / Absent / Late. Use "All Present / All Absent / All Late" to mark everybody shown.
  4. Click "Save attendance". Marking the same student and date again simply UPDATES the old mark (no duplicates).
  5. "clear" next to a saved status removes that mark.

HOW TO VIEW
  Date-wise view  : Attendance -> "Date-wise view" -> pick any date; filter by branch, status or student.
  Percentages     : Attendance -> "Attendance %" (optional from/to dates, "below 75%" filter).
  Student history : Students page -> "History" button (or click a student's name anywhere).
                    Filters: month, year, from/to, status, text search. Shows monthly and year-wise tables.
  Monthly report  : "Reports" -> choose month + branch -> Export CSV / Export PDF / Print report.
  Dashboard       : today's Present / Absent / Late, overall %, monthly overview and charts (real data only).

RULES USED FOR PERCENTAGE
  Attendance % = (Present days + Late days x LATE_WEIGHT) / Total attendance days x 100
  - LATE_WEIGHT is 1 by default (a Late day counts as attended). To count Late as half a day, add this line to .env:  LATE_WEIGHT=0.5
  - "Total attendance days" for a student = the days on which that student HAS a mark.
    Days with no mark are not counted for or against the student.
  - "Branch" means the student's Department (the existing students table has no separate branch column).
  - Attendance cannot be marked for a future date (tomorrow is allowed because of time zones).
  - If a student is deleted, that student's attendance records are deleted with them.

SELF-TEST (optional, safe for your real data)
  With the app running:   node tests/api-test.js
  It creates its own temporary students (roll no. ZZTEST...) with dates in March 1999, checks marking, duplicates,
  percentages, history, reports, CSV/PDF and the dashboard numbers, then deletes everything it created.
