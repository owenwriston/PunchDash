// Where the PHP app lives.
//  - `npm run dev`   : React on :5173, API calls go through the Vite proxy (/api -> XAMPP)
//  - built (dist/)   : served by Apache from the same host as the PHP files
// If your XAMPP folder is not named CMSC447, change PHP_FOLDER.
const PHP_FOLDER = '/CMSC447';

// In dev the PHP pages are on port 80 while React is on :5173
const PHP_ORIGIN = import.meta.env.DEV ? 'http://localhost' : '';

export const API_BASE = import.meta.env.DEV ? '/api' : `${PHP_FOLDER}/api`;

// Link to one of the PHP pages in CMSC447/frontend/
export const phpPage = (page) => `${PHP_ORIGIN}${PHP_FOLDER}/frontend/${page}`;

// The PHP page that shows a single project (open with ?pid=N)
export const PROJECT_PAGE = 'project-display.php';
