# DKPS — School Management & Academic Platform

A modern, integrated school management platform developed for
**De Kings Perfection Private School (DKPS)**.

DKPS brings students, teachers and school administrators together
through a centralized digital platform for academic management,
computer-based examinations, assessment scoring, result publication
and school communication.

Built with modern web technologies, the platform is designed to
reduce administrative workload, improve academic efficiency and
provide a seamless experience across mobile phones, tablets and
desktop computers.

[![Next.js](https://img.shields.io/badge/Next.js-16-black)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Database-3ECF8E)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Hosted_on-Vercel-black)](https://vercel.com/)
[![Status](https://img.shields.io/badge/Status-Active_Development-success)]()

## Live Website

**https://dekps.vercel.app**

The platform is actively developed for real-world school operations.

---

## Table of Contents

- Project Overview
- Project Objectives
- Platform Architecture
- Public Website
- Student Portal
- Teacher Portal
- Administration Portal
- Computer-Based Testing
- Academic Assessment System
- Excel Integration
- Result Publication
- Security and Data Protection
- Performance Optimization
- User Interface and Experience
- Technology Stack
- Project Structure
- Local Development
- Environment Variables
- Database Configuration
- Deployment
- Development Roadmap
- Future Vision
- Developer
- License

---

## Project Overview

DKPS is a full-stack educational technology solution designed
to digitize and simplify everyday school operations.

The platform replaces fragmented paper-based processes and
manual spreadsheets with an integrated system that connects
academic records, examinations, teacher activities and student
performance.

Unlike a conventional school website, DKPS combines a public-facing
school website with dedicated portals for different categories
of users.

Each portal provides functionality appropriate to the user's role,
responsibilities and access permissions.

## Project Objectives

- Digitize school academic operations.
- Reduce manual score calculation and result preparation.
- Improve communication between students and teachers.
- Provide convenient access to academic records.
- Support secure computer-based examinations.
- Automate repetitive administrative tasks.
- Minimize errors during score entry and result processing.
- Maintain accurate and organized academic records.
- Improve accessibility through mobile-first development.
- Establish a scalable foundation for future educational technology.

---

## Platform Architecture

DKPS consists of four interconnected sections:

| Platform       | Purpose                                        |
| -------------- | ---------------------------------------------- |
| Public Website | School information, notices and portal access  |
| Student Portal | Academic activities, examinations and results  |
| Teacher Portal | Teaching, assessment and classroom management  |
| Admin Portal   | Centralized school and academic administration |

### System Architecture

```mermaid
flowchart TD
    A[DKPS Platform] --> B[Public Website]
    A --> C[Student Portal]
    A --> D[Teacher Portal]
    A --> E[Admin Portal]

    B --> F[Next.js Application]
    C --> F
    D --> F
    E --> F

    F --> G[Server API Routes]
    G --> H[Authentication and Authorization]
    H --> I[Supabase]
    I --> J[(PostgreSQL Database)]
```

The application uses Next.js for its frontend and server-side
application logic, with Supabase providing authentication,
database services and PostgreSQL-backed academic data management.

---

## Public Website

The public-facing website serves as the primary entry point
for the DKPS platform.

### Features

- Responsive school homepage.
- Academic session information.
- School notices and announcements.
- Student dashboard access.
- Online result checking.
- Publication-aware result availability.
- Consistent school branding.
- Mobile-friendly navigation.

---

## Student Portal

The student portal provides students with personalized access
to their academic activities and records.

Students authenticate using their assigned school login ID
and PIN.

### Dashboard

- Personalized student information.
- Class identification.
- Prefect identification where applicable.
- Current academic term and session.
- Academic announcements.
- Upcoming tests and examinations.
- Assignment deadlines.
- Academic performance summaries.
- Quick access to available academic services.

### Academic Results

- Access to published academic results.
- Subject-by-subject performance.
- Continuous assessment scores.
- Examination scores.
- Overall averages and grades.
- Academic remarks.
- Historical academic records.
- Partial result identification.

### Academic Progress

- Academic performance across terms.
- Subject performance analysis.
- Strongest and weakest subjects.
- Marked assignment history.
- Academic progress monitoring.

### Assignments

- View published assignments.
- Monitor submission deadlines.
- Submit assignment responses.
- Access marked assignments and scores.

### Examinations

- Access available computer-based tests.
- Participate in scheduled examinations.
- Enter authorized assessment access codes.
- View assessment availability.
- Complete examinations through a responsive interface.

---

## Teacher Portal

The teacher portal provides educators with tools for managing
their assigned classes, subjects and academic responsibilities.

Teacher accounts are authenticated using Supabase Auth.

### Teacher Dashboard

- Assigned classes and subjects.
- Student population summaries.
- Pending academic tasks.
- Missing score indicators.
- Assignment submission notifications.
- Assessment summaries.
- Score Entry Progress tracking.

### Class Management

- View assigned classes.
- Access authorized student lists.
- View assigned subjects.
- Manage personal student arrangements.
- Maintain consistent student ordering across relevant pages.

### Subject Arrangement

- Personalized subject ordering.
- Class-specific student arrangement.
- Synchronized subject ordering across assigned classes.
- Preservation of existing subject access permissions.
- Mobile-friendly arrangement controls.

### Score Management

- Online score entry.
- Continuous assessment entry.
- Examination score entry.
- Component-based assessment entry.
- Student and subject-based score management.
- Score validation.
- Score history.
- Score submission for administrative approval.
- Published score correction workflows.

### Score Entry Progress

Teachers can monitor the completion of scores for their
assigned subjects.

Progress is calculated from the required and saved scores
rather than administrative approval alone.

For component-based subjects, progress considers the required
assessment components.

This allows teachers to identify incomplete academic records
before submitting scores.

### Assignment Management

- Create and manage assignments.
- Publish assignments to students.
- Review student submissions.
- Mark submitted work.
- Receive submission notifications.

### Tests and Examinations

- Create tests and examinations.
- Configure assessment settings.
- Create and manage questions.
- Manage question banks.
- Configure assessment schedules.
- Review student attempts.
- Manage assessment publication.
- Perform authorized assessment locking and unlocking.

---

## Administration Portal

The administration portal provides centralized control over
school operations and academic records.

### Student Management

- Student registration and record management.
- Student login ID administration.
- Class allocation.
- Active and inactive student management.
- Academic subject allocation.
- Senior secondary elective management.

### Teacher Management

- Teacher account management.
- Class teacher assignments.
- Subject teacher assignments.
- Teacher access management.
- Teacher account activation and deactivation.

### Academic Management

- Academic session management.
- Academic term configuration.
- Active term selection.
- Term locking.
- Class and subject management.
- Prefect management.
- School notices and announcements.

### Score Administration

- Class and school-wide broadsheets.
- Teacher score submission review.
- Score approval workflows.
- Identification of outstanding subjects.
- Excel template download.
- Excel workbook upload.
- Score import validation.
- Published score protection.
- Published result correction.

### Assessment Administration

- Test and examination management.
- Assessment publication.
- Bulk assessment publication.
- Bulk assessment locking and unlocking.
- Assessment access management.
- Question management.
- Student attempt monitoring.
- Automatic and manual assessment configuration.

---

## Computer-Based Testing

DKPS includes an integrated Computer-Based Testing system
for conducting digital academic assessments.

The CBT system is connected to the broader academic scoring
and assessment management workflows.

### Core Features

- Online tests and examinations.
- Multiple-choice questions.
- Image-supported questions.
- Passage-based questions.
- Question bank management.
- Assessment scheduling.
- Server-side timing enforcement.
- Automatic answer saving.
- Question randomization where configured.
- Automatic marking of supported objective questions.
- Assessment access codes.
- Assessment locking and unlocking.
- Student attempt monitoring.
- Examination submission.
- Assessment result synchronization.

### Assessment Workflow

```mermaid
flowchart TD
    A[Create Assessment] --> B[Configure Settings]
    B --> C[Add Questions]
    C --> D[Publish Assessment]
    D --> E[Student Access]
    E --> F[Answer Questions]
    F --> G[Submit Assessment]
    G --> H[Mark Assessment]
    H --> I[Review and Synchronize Scores]
```

Assessment access, availability and submission rules are
validated through server-side application logic.

---

## Academic Assessment System

DKPS supports both traditional and component-based assessment
models.

### Traditional Scoring

| Assessment            | Maximum Score |
| --------------------- | ------------- |
| Continuous Assessment | 40            |
| Examination           | 60            |
| Total                 | 100           |

### Component-Based Scoring

The component-based system allows academic assessments to
be divided into multiple configured scoring components.

These components can include:

- Class tests.
- Assignments.
- Continuous assessment components.
- Computer-based assessments.
- Manual assessment components.
- Examination components.

Component scoring supports configurable maximum scores
and synchronization with the academic scoring system.

### Hybrid Assessment

Traditional and component-based scoring can coexist within
the platform.

This allows the school to configure assessment methods
according to academic requirements without forcing every
subject to use the same assessment structure.

### Score Approval Workflow

```mermaid
flowchart TD
    A[Teacher Enters Scores] --> B[Validate Scores]
    B --> C[Submit Scores]
    C --> D[Admin Review]
    D --> E{Approved?}
    E -->|No| F[Correction Required]
    F --> A
    E -->|Yes| G[Eligible for Publication]
    G --> H[Publish Results]
    H --> I[Student Result Access]
```

The approval workflow separates teacher score submission
from administrative result publication.

---

## Excel Integration

DKPS supports Microsoft Excel integration for academic
score management.

The Excel workflow provides an alternative to direct online
score entry and supports existing school administrative
processes.

### Features

- Download structured broadsheet templates.
- Download class-specific academic workbooks.
- Complete scores offline.
- Upload completed Excel files.
- Review imported scores before saving.
- Validate score ranges.
- Identify changes to existing scores.
- Support traditional and component-based subjects.
- Download and import component assessment workbooks.
- Protect applicable approved and published scores.

### Excel Workflow

```mermaid
flowchart LR
    A[Download Template] --> B[Enter Scores Offline]
    B --> C[Upload Workbook]
    C --> D[Validate and Review]
    D --> E[Save Scores]
    E --> F[Approval]
    F --> G[Publication]
```

Excel integration is implemented using ExcelJS and SheetJS.

---

## Result Publication

The result publication system provides controlled access
to student academic results.

### Standard Publication

Standard publication requires the applicable academic
scores and approval requirements to be satisfied before
results can be published.

The system checks for outstanding subjects and incomplete
academic records.

### Partial Publication — Publish Anyway

DKPS supports an alternative publication workflow for
situations where some subjects are not yet ready.

Authorized administrators can publish eligible approved
subjects without publishing incomplete or unapproved
subjects.

The system provides:

- Publication readiness checks.
- Outstanding subject identification.
- Publication review popup.
- Class-specific publication information.
- Required reasons for partial publication.
- Publication audit records.
- Partial result identification.
- Average and grade calculation based on included subjects.
- Protection of previously published subject scores.
- Subsequent publication when remaining subjects are ready.

Unpublished subjects are not automatically treated as
zero scores.

Partial publication is controlled by a server-side
feature flag and requires the corresponding database
migration.

### Published Result Corrections

Authorized correction workflows allow published academic
records to be corrected while maintaining appropriate
validation and score protection.

---

## Security and Data Protection

Academic information requires careful access management.

DKPS incorporates application-level and database-level
mechanisms for protecting academic records.

### Security Features

- Teacher authentication through Supabase Auth.
- Student login ID and PIN authentication.
- Administrative access controls.
- Server-side authorization.
- Class and subject permission validation.
- Inactive account restrictions.
- Server-side score validation.
- Assessment access verification.
- Examination timing validation.
- Assessment locking.
- Score submission and approval restrictions.
- Published result protection.
- Environment-based secret management.
- Publication audit records.

### Data Privacy

Student records, authentication credentials, examination
questions and academic information should not be committed
to public repositories.

Privileged database operations are performed through
authorized server-side application routes.

Sensitive environment variables must never be exposed
through public frontend configuration.

Security and permission checks remain an ongoing part of
platform development and maintenance.

---

## Performance Optimization

DKPS is designed to provide a responsive experience across
different devices and network conditions.

Current optimization work includes:

- Parallel execution of independent database queries.
- Reduction of redundant database requests.
- Efficient dashboard data processing.
- Optimized teacher profile loading.
- Improved teacher statistics retrieval.
- Optimized student dashboard queries.
- Improved teacher score and class data retrieval.
- Optimized student academic progress retrieval.
- Database indexing and query performance review.
- Progressive loading of secondary dashboard information.

Performance optimization prioritizes actual request
efficiency while preserving fresh academic information,
authorization and assessment security.

Further CBT loading optimization and production
performance verification remain planned.

---

## User Interface and Experience

DKPS follows a mobile-first design approach.

The interface combines a professional navy-and-gold visual
identity with consistent academic dashboards and responsive
navigation.

### Design Principles

- Mobile-first development.
- Responsive desktop and tablet layouts.
- Consistent school branding.
- Clear navigation.
- Compact academic controls.
- Readable typography.
- Accessible form controls.
- Structured academic information.
- Contextual confirmation dialogs.
- Reduced unnecessary internal scrolling.
- Clear feedback during academic operations.

---

## Technology Stack

### Frontend

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS
- Custom CSS
- Next.js App Router

### Backend

- Next.js API Routes
- Node.js
- Supabase
- PostgreSQL
- PostgreSQL functions and RPCs

### Authentication

- Supabase Auth
- Teacher session management
- Student PIN authentication
- Administrative authorization

### Data Processing

- ExcelJS
- SheetJS (xlsx)
- TypeScript data validation
- PostgreSQL queries and functions

### Hosting and Development

- Vercel
- GitHub
- Git
- npm
- ESLint
- Turbopack

---

## Project Structure

```text
dekps-website/
│
├── app/
│   ├── admin/
│   │   ├── assignments/
│   │   ├── broadsheet/
│   │   ├── cbt/
│   │   ├── electives/
│   │   ├── notices/
│   │   ├── prefects/
│   │   ├── published-corrections/
│   │   ├── score-submissions/
│   │   ├── students/
│   │   ├── subjects/
│   │   ├── teachers/
│   │   └── terms/
│   │
│   ├── teacher/
│   │   ├── assignments/
│   │   ├── broadsheet/
│   │   ├── cbt/
│   │   ├── classes/
│   │   ├── profile/
│   │   ├── published-corrections/
│   │   ├── score-history/
│   │   ├── score-submissions/
│   │   ├── scores/
│   │   └── subject-arrangement/
│   │
│   ├── dashboard/
│   ├── assignments/
│   ├── cbt/
│   ├── results/
│   ├── api/
│   ├── layout.tsx
│   └── page.tsx
│
├── lib/
├── public/
├── supabase/
├── tests/
├── package.json
├── package-lock.json
├── next.config.ts
├── tsconfig.json
└── README.md
```

The structure above highlights the major application
directories and is not an exhaustive file listing.

---

## Main Application Routes

| Route                          | Description                    |
| ------------------------------ | ------------------------------ |
| `/`                            | Public school homepage         |
| `/dashboard`                   | Student dashboard              |
| `/results`                     | Online result checking         |
| `/cbt`                         | Student tests and examinations |
| `/assignments`                 | Student assignments            |
| `/teacher`                     | Teacher portal                 |
| `/teacher/broadsheet`          | Teacher broadsheet             |
| `/teacher/scores`              | Teacher score management       |
| `/teacher/cbt`                 | Teacher assessment management  |
| `/teacher/classes`             | Assigned classes               |
| `/admin`                       | Administration portal          |
| `/admin/students`              | Student management             |
| `/admin/teachers`              | Teacher management             |
| `/admin/broadsheet`            | Academic scores and results    |
| `/admin/cbt`                   | Assessment administration      |
| `/admin/score-submissions`     | Score approval                 |
| `/admin/published-corrections` | Result corrections             |
| `/admin/terms`                 | Academic term management       |

Access to protected routes and operations depends on
the applicable authentication and authorization rules.

---

## Local Development

### Prerequisites

- Node.js 20.9 or later.
- npm.
- Git.
- An authorized Supabase project.
- The required DKPS database schema and migrations.

### 1. Clone the Repository

```bash
git clone https://github.com/feyintioluwa/dekps-website.git
```

### 2. Navigate to the Project

```bash
cd dekps-website
```

### 3. Install Dependencies

```bash
npm ci
```

### 4. Configure Environment Variables

Create a `.env.local` file in the project root.

Configure the required Supabase credentials,
administrative secrets and applicable feature flags.

### 5. Start Development Server

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

### 6. Run Lint Checks

```bash
npm run lint
```

### 7. Create Production Build

```bash
npm run build
```

### 8. Start Production Server

```bash
npm run start
```

---

## Environment Variables

Create a `.env.local` file with the appropriate values.

The following configuration uses placeholders only.

```env
# Supabase server configuration

SUPABASE_URL=your_supabase_project_url
SUPABASE_SECRET_KEY=your_supabase_secret_key
SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key

# Supabase public configuration

NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key

# Administrative authorization

ADMIN_KEY=your_secure_admin_key

# Academic feature flags

DKPS_COMPONENT_SCORING=true
DKPS_COMPONENT_CONFIGURATION=true
DKPS_PARTIAL_PUBLICATION_STAGING=true

# Optional verified assessment deletion feature
# Enable only after the required migration and verification.

DKPS_TEACHER_FINAL_DELETE_VERIFIED=false
```

### Important Notes

- Never commit `.env.local` to GitHub.
- Never expose Supabase secret keys in frontend code.
- Use secure, unique administrative credentials.
- Configure production variables separately in Vercel.
- Feature flags must match installed database capabilities.
- Redeploy after changing production environment variables.
- Review legacy CBT configuration separately if applicable.

The partial publication feature flag retains its original
staging-related name for compatibility with the current
application implementation.

---

## Database Configuration

DKPS uses PostgreSQL through Supabase.

The database manages relationships between students,
teachers, classes, subjects, academic terms, assessments
and published academic records.

### Major Database Entities

| Table                          | Purpose                            |
| ------------------------------ | ---------------------------------- |
| `students`                     | Student records                    |
| `teachers`                     | Teacher records                    |
| `classes`                      | School classes                     |
| `subjects`                     | Academic subjects                  |
| `terms`                        | Academic terms and sessions        |
| `class_subjects`               | Class subject relationships        |
| `student_subjects`             | Student subject enrollment         |
| `teacher_classes`              | Teacher class assignments          |
| `teacher_subjects`             | Teacher subject assignments        |
| `scores`                       | Academic scores                    |
| `score_submissions`            | Score approval workflow            |
| `student_results`              | Published academic results         |
| `assessments`                  | Tests and examinations             |
| `attempts`                     | Student assessment attempts        |
| `assignments`                  | Academic assignments               |
| `assignment_submissions`       | Student assignment submissions     |
| `notices`                      | School announcements               |
| `prefects`                     | Student leadership records         |
| `dkps_score_plans`             | Component assessment configuration |
| `dkps_score_plan_components`   | Assessment component definitions   |
| `dkps_component_scores`        | Individual component scores        |
| `teacher_student_order`        | Personal student arrangement       |
| `teacher_global_subject_order` | Personal subject arrangement       |

Additional tables and database functions support
administrative operations and assessment workflows.

### Database Setup

Database scripts are maintained within the `supabase/`
directory and through approved database migrations.

Before configuring a new environment:

1. Create an authorized Supabase project.
2. Install the required base database schema.
3. Apply applicable migrations in their verified order.
4. Configure authentication and permissions.
5. Verify database functions and relationships.
6. Configure the application environment variables.
7. Test using non-production academic records.

Historical SQL files may depend on earlier database
structures.

Do not execute all historical scripts indiscriminately
against an existing production database.

A consolidated fresh-install migration sequence should
be maintained as part of future deployment improvements.

---

## Deployment

The DKPS application is hosted on Vercel.

### Deployment Workflow

```mermaid
flowchart LR
    A[Local Development] --> B[Build and Test]
    B --> C[Git Commit]
    C --> D[GitHub]
    D --> E[Vercel Deployment]
    E --> F[Production Website]
```

### Deployment Instructions

1. Import the DKPS repository into Vercel.
2. Select the Next.js framework configuration.
3. Configure the required environment variables.
4. Ensure the corresponding Supabase migrations are installed.
5. Build and deploy the application.
6. Verify authentication and protected operations.
7. Test student, teacher and administrative workflows.

### Production URL

https://dekps.vercel.app

---

## Testing and Quality Assurance

DKPS includes ongoing functional testing and application
verification.

Testing areas include:

- Student authentication.
- Teacher authentication.
- Administrative authorization.
- Class and subject access permissions.
- Score entry validation.
- Component scoring calculations.
- Excel workbook synchronization.
- Score approval.
- Standard result publication.
- Partial result publication.
- Published score protection.
- Examination access.
- Assessment locking.
- Mobile responsiveness.
- Production build compatibility.

Existing automated tests cover selected assessment
component and workbook logic.

Additional regression testing remains part of the
development roadmap.

---

## Development Roadmap

### Implemented Features

- [x] Public school website
- [x] Student portal
- [x] Teacher portal
- [x] Administration portal
- [x] Student authentication
- [x] Teacher authentication
- [x] Academic term management
- [x] Class and subject management
- [x] Teacher assignment management
- [x] Student elective management
- [x] Online score entry
- [x] Excel broadsheet integration
- [x] Teacher score approval workflow
- [x] Computer-based testing
- [x] Assignment management
- [x] Academic progress tracking
- [x] Score Entry Progress
- [x] Student arrangement synchronization
- [x] Subject arrangement synchronization
- [x] Component-based scoring
- [x] Hybrid academic assessment
- [x] Automatic CBT configuration
- [x] Assessment locking and unlocking
- [x] Bulk assessment controls
- [x] Single-screen CBT workspace
- [x] Question bank improvements
- [x] Admin score review improvements
- [x] Outstanding subject identification
- [x] Partial result publication
- [x] Publication review popup
- [x] Published score correction
- [x] Admin Excel workspace redesign

### Current Optimization and Verification

- [ ] Production verification of portal speed improvements
- [ ] CBT loading speed optimization
- [ ] Consistent confirmation dialogs across all portals
- [ ] Comprehensive mobile usability audit
- [ ] Desktop layout consistency audit
- [ ] Final security and permission review
- [ ] Full regression testing
- [ ] Final deployment verification

Implemented features may continue to receive improvements
and production verification.

### Future Development

- [ ] Enhanced attendance management
- [ ] Integrated school fee management
- [ ] Parent portal
- [ ] Enhanced academic analytics
- [ ] Expanded reporting capabilities
- [ ] Automated academic notifications
- [ ] Multi-school architecture
- [ ] School-specific branding and configuration
- [ ] School subscription and billing infrastructure

Future features are proposed development directions
rather than currently available functionality.

---

## Future Vision

DKPS is currently developed around the academic and
administrative requirements of De Kings Perfection
Private School.

The long-term vision is to evolve the platform into
a scalable educational Software as a Service (SaaS)
solution capable of serving multiple schools.

The proposed multi-school architecture would include:

- Independent school environments.
- Strict school-level data isolation.
- School-specific branding.
- Configurable academic structures.
- Independent teacher and student management.
- School-specific roles and permissions.
- Subscription management.
- Centralized platform administration.

The objective is to create an adaptable educational
technology platform that supports schools of different
sizes and operational requirements.

---

## Engineering Highlights

DKPS demonstrates practical full-stack software
engineering through the development of a real-world
educational platform.

Technical areas addressed include:

- Full-stack application architecture.
- Relational database design.
- Authentication and authorization.
- Role-specific application workflows.
- Server-side API development.
- Academic business logic.
- Database functions and transactions.
- Excel import and export.
- Computer-based examination management.
- Responsive interface development.
- Data validation and integrity.
- Query performance optimization.
- Cloud deployment.
- Incremental feature development.
- Production maintenance.

The platform is continuously improved based on
operational requirements and user feedback.

---

## Developer

**Agounnon Matthew Feyintioluwa**

Full-Stack Developer

Developer of DKPS School Management & Academic Platform.

### Developer Technologies

- React
- Next.js
- TypeScript
- JavaScript
- Node.js
- PostgreSQL
- Supabase
- REST APIs
- Responsive Web Development

### Links

- GitHub: https://github.com/feyintioluwa
- DKPS Website: https://dekps.vercel.app
- CVCommit: https://cvcommit.vercel.app

---

## Contributions

This project is maintained for the operational
requirements of DKPS.

Proposed contributions and modifications should be
reviewed by the project maintainer before implementation,
particularly where they affect academic records,
authentication, examination security or result publication.

---

## License

No public open-source license is specified in this README.

Use, reproduction, redistribution and commercial deployment
are subject to applicable permissions and ownership rights.

---

## Acknowledgements

Developed to support the digital transformation of
De Kings Perfection Private School.

Built with the goal of improving educational administration,
academic accessibility and the everyday experience of
students, teachers and school administrators.

---

**DKPS — Connecting Education, Technology and Excellence.**
