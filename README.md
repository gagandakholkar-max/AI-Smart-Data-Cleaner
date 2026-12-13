About the project
AI Smart Data Cleaner is a full-stack web application for analyzing and cleaning tabular datasets. It helps users identify data-quality issues, apply cleaning operations, review changes, and maintain a history of their work. Its AI assistant uses dataset summaries to suggest useful cleaning actions, while the application validates the proposed operations before they are applied.

The current codebase is built with React, TypeScript, Vite, Express, Firebase, and Google Gemini. Java and Spring Boot are not part of the current implementation; they can be considered for a future Java-based version.
Dashboard preview
The following image is a visual concept/mockup for the project README. It is not a screenshot captured from the running application.

<div align="center">
  <img src="docs/images/dashboard-mockup.png" alt="Conceptual AI Smart Data Cleaner dashboard" width="100%" />
</div>Key features
- User authentication: Firebase Authentication with Google sign-in.
- Dataset upload: Import supported CSV and Excel workbooks.
- Data preview and workspace: Inspect datasets and work with their records.
- Data cleaning operations: Trim whitespace, remove exact or selected-column duplicates, handle missing values, standardize dates and phone numbers, normalize text case and column names, validate email values, rename or drop columns, change data types, sort rows, and find/replace values.
- AI assistant: Analyze dataset context and receive AI-generated cleaning recommendations.
- Review before applying: Review suggested operations and changes in the cleaning workspace.
- Reports and history: Review data-quality reports and previous cleaning activity.
- Admin console: Provide administrator-oriented management views.
- Security rules: Firebase security rules define ownership and access boundaries for user data.
Technology stack
Area	Technologies
Frontend	React 19, TypeScript, Vite
Styling / UI	Tailwind CSS, Lucide React, Motion
Backend	Node.js, Express, TypeScript
Authentication	Firebase Authentication
Database	Cloud Firestore
AI integration	Google Gemini API (@google/genai)
File processing	Papa Parse, ExcelJS
Build and development	npm, Vite, tsx


Application structure
AI-Smart-Data-Cleaner/
├── src/
│   ├── components/
│   │   ├── AuthScreen.tsx
│   │   ├── DashboardView.tsx
│   │   ├── UploadView.tsx
│   │   ├── WorkspaceView.tsx
│   │   ├── AiAssistantView.tsx
│   │   ├── ReportsHistoryView.tsx
│   │   └── AdminConsoleView.tsx
│   ├── lib/
│   │   ├── dataEngine.ts
│   │   ├── fileParser.ts
│   │   ├── firebase.ts
│   │   └── firestoreService.ts
│   ├── types/
│   │   └── cleaner.ts
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── docs/
│   └── images/
│       ├── dashboard-mockup.png
│       └── project-banner.png
├── server.ts
├── firestore.rules
├── security_spec.md
├── firebase-applet-config.json
├── package.json
└── README.md
Getting started
Prerequisites
- Node.js (use a current supported LTS release)
- npm
- A Firebase project configured for Authentication and Cloud Firestore
- A Google Gemini API key for AI-powered features
1. Clone the repository
git clone https://github.com/YOUR-USERNAME/AI-Smart-Data-Cleaner.git
cd AI-Smart-Data-Cleaner
Replace YOUR-USERNAME with your GitHub username.
2. Install dependencies
npm install
3. Configure environment variables
Create a .env file in the project root using .env.example as a reference:
GEMINI_API_KEY=your_gemini_api_key
APP_URL=http://localhost:3000
Keep real API keys private. Do not commit .env or other secret files to GitHub. Configure Firebase client settings using the Firebase configuration expected by this project, and review the Firebase Admin setup for your local environment before running the server.
4. Run the application
npm run dev
Open the local URL printed in the terminal. The development server's port is determined by the Vite/server configuration.
5. Create a production build
npm run build
To run the TypeScript check:
npm run lint
Security and privacy
Security controls are an important part of this project. The repository includes firestore.rules and security_spec.md describing ownership and access requirements.
- Keep API keys and service-account credentials out of source control.
- Apply and test Firestore security rules in the Firebase project before using real data.
- Restrict dataset access to the authenticated owner and authorized administrators.
- Treat uploaded files and dataset values as untrusted input.
- Review AI suggestions before applying cleaning operations.
- Avoid sending unnecessary personal or confidential data to an AI service.
See [security_spec.md](security_spec.md) for the project's security requirements.
Documentation and project images
- [Security specification](security_spec.md)
- [Project banner](docs/images/project-banner.png)
- [Dashboard concept image](docs/images/dashboard-mockup.png)
Current implementation note
This repository is the React/TypeScript + Express + Firebase + Gemini implementation supplied for this project. The earlier proposed Java/Spring Boot + MySQL + Ollama stack is a possible future direction, not the technology currently present in this source code.
Contributing
1. Fork the repository.
2. Create a feature branch: git checkout -b feature/your-feature.
3. Commit your changes with a clear message.
4. Push the branch and open a pull request describing the change and how it was tested.
License
No license file was included in the supplied source project. Add a LICENSE file and update this section before distributing the project or accepting external contributions.
