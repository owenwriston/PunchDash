# Viewing and Running the PunchDash Website

PunchDash is a website built on a three tier system architecture consisting of a web client frontend, a PHP backend, and a MySQL database and file storage layer. To view and run the website locally in a web browser, set up the following environment components:

## 1. Local Web Server & Database (XAMPP Control Panel, PHP, & MySQL / phpMyAdmin)
* Install and launch the XAMPP Control Panel (which includes the Apache web server, PHP backend environment, and MySQL database server).
* Start both the Apache and MySQL modules in the XAMPP Control Panel so that the PHP backend services and local database are active.
* Open phpMyAdmin (`http://localhost/phpmyadmin`), create a database, and either import `/Database/Blank DB/punchdash-db.sql` for an empty database or import `/Database/Demo/punchdash-db-demo.sql` to include sample data.
* Verify that the required database tables are initialized in phpMyAdmin: `users`, `projects`, `project_users`, `floorplans`, `floorplan_users`, `tasks`, `task_users`, `task_comments`, and `attachments`.

## 2. Source Code & Repository Setup
* Clone or download the project repository (PunchDash) from GitHub (`https://github.com/owenwriston/PunchDash`).
* Place the project files inside your local web server's root directory (specifically, the `htdocs` folder created by XAMPP) and ensure proper folder read and write permissions so the server can store uploaded floorplan PDFs (`uploads/floorplans/`) and task photo and video attachments (`uploads/attachments/`).

## 3. Frontend Runtime & React UI Setup
* Ensure Node.js is installed on your machine to run the React frontend.
* Run `npm install` inside the `PunchDash/react` directory (where `package.json` is located) to install React and PDF.js.
* Run `npm run dev` inside `PunchDash/react` to start the local React server (or run `npm run build` to prepare the website files to open directly through XAMPP).

## 4. Accessing PunchDash in a Web Browser
* Open a supported web browser on a desktop computer or iPad (like Chrome or Windows).
* Navigate to the local host URL for the website (such as `http://localhost/PunchDash/main.php` or the local React development port).
* On the Login screen, sign in with an existing account from the `users` table (such as the default Admin with password "adminuser") or click Create account to register a new user, complete validation, and access the Project Dashboard.
