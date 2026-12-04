# AttendX – Student & Attendance Management System

AttendX is a web-based Student and Attendance Management System built with Node.js and PostgreSQL. It helps manage student records, track daily attendance, calculate attendance percentages, and generate reports.

## Features

- **Dashboard:** View student statistics and attendance summaries.
- **Student Management:** Add, edit, delete, and search student records.
- **Attendance Management:** Mark students as Present, Absent, or Late.
- **Attendance Tracking:** View date-wise attendance and student history.
- **Attendance Percentage:** Calculate attendance percentages with customizable Late-day weighting.
- **Reports:** Generate monthly attendance reports in CSV and PDF formats.
- **Cloud Database:** Store student and attendance records in a PostgreSQL database.

## Tech Stack

- **Backend:** Node.js, Express.js
- **Frontend:** HTML, CSS, JavaScript
- **Database:** PostgreSQL
- **PDF Reports:** PDF generation module

## Project Structure

```text
AttendX/
│
├── app.js
├── index.html
├── style.css
├── server.js
├── attendance.js
├── pdf.js
├── package.json
├── package-lock.json
├── start.bat
└── README.md
</>
## Installation & Setup

### 1. Install Node.js

Download and install the LTS version of Node.js:

https://nodejs.org/

### 2. Setup PostgreSQL Database

Create a cloud PostgreSQL database using Neon:

https://neon.tech/

Copy your database connection string.

### 3. Run the Application

1. Open the AttendX project folder.
2. Double-click `start.bat`.
3. Wait for the required dependencies to install.
4. Open the application in your browser.
5. Enter your PostgreSQL connection string.
6. Click **Connect & Save**.

## Attendance Workflow

1. Open the Attendance section.
2. Select an attendance date.
3. Choose Present, Absent, or Late for each student.
4. Save attendance records.
5. View attendance history and percentages.
6. Export monthly reports in CSV or PDF format.

## Security

- Never upload `.env` files.
- Never commit database passwords or API secrets.
- Keep database credentials private.

## Developer

**Mudassir Husain**

GitHub: https://github.com/mudassirhusain2991-lab

---

*AttendX – Simplifying Student Records and Attendance Management.*
