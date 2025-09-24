# Overview

This is a Vietnamese reverse image search application designed to help users identify the original source and potential copyright ownership of images. The system analyzes uploaded images or URLs to find similar images across the web, determines the most likely original source, and provides legal guidance on image usage. The application serves content creators, marketers, legal teams, and editors who need to verify image provenance before use.

The core workflow involves: image upload/URL input → metadata extraction → reverse image search → source ranking → legal risk assessment → comprehensive reporting with actionable recommendations.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
- **React + TypeScript**: Single-page application using React 18 with TypeScript for type safety
- **Vite**: Build tool and development server for fast development and optimized production builds
- **Wouter**: Lightweight client-side routing library
- **Tailwind CSS + Shadcn/ui**: Utility-first CSS framework with pre-built component library
- **TanStack Query**: Server state management and caching for API interactions
- **React Hook Form**: Form handling and validation

## Backend Architecture
- **Express.js**: Node.js web framework serving both API endpoints and static files
- **TypeScript**: Full-stack type safety with shared schema definitions
- **Modular Service Layer**: Separate services for image analysis, reverse search, metadata collection, and scoring
- **File Upload Handling**: Multer middleware for processing image uploads with size and type validation

## Database Design
- **PostgreSQL**: Primary database using Neon serverless platform
- **Drizzle ORM**: Type-safe database queries and schema management
- **Relational Schema**: Normalized tables for users, queries, candidates, evidence, and analysis metrics
- **Shared Schema**: Common TypeScript definitions between frontend and backend

## Image Processing Pipeline
- **Sharp**: High-performance image processing for metadata extraction and format conversion
- **ExifReader**: EXIF/IPTC/XMP metadata extraction for copyright and creation date information
- **pHash Generation**: Perceptual hashing for image similarity detection
- **Multi-format Support**: JPG, PNG, WebP with configurable size limits

## Reverse Search Integration
- **Google Cloud Vision API**: Web Detection for finding visually similar images and pages
- **Wayback Machine CDX API**: Historical snapshot analysis for first-seen date determination
- **Web Scraping**: Cheerio-based metadata collection from candidate URLs
- **Configurable Providers**: Extensible architecture for additional search engines (Bing, TinEye)

## Scoring and Analysis Engine
- **Domain Classification**: Automatic categorization of sources (stock, author, portfolio, news, social, aggregator)
- **Evidence Weighting**: Multi-factor scoring based on EXIF consistency, publication dates, domain authority
- **Confidence Calculation**: Statistical confidence scoring for source authenticity
- **Legal Risk Assessment**: Automated risk categorization with actionable recommendations

## Data Flow Architecture
1. **Upload Processing**: File validation → metadata extraction → database storage
2. **Search Orchestration**: Parallel execution of multiple search providers
3. **Candidate Collection**: URL deduplication → metadata enrichment → evidence gathering
4. **Scoring Pipeline**: Domain classification → date analysis → confidence calculation
5. **Report Generation**: Best source selection → legal warnings → export formatting

# External Dependencies

## Cloud Services
- **Neon Database**: Serverless PostgreSQL hosting with connection pooling
- **Google Cloud Vision API**: Reverse image search and web detection capabilities
- **Wayback Machine CDX API**: Internet Archive historical snapshot queries

## Image Processing
- **Sharp**: Native image processing library for metadata and transformations
- **ExifReader**: EXIF/IPTC/XMP metadata extraction from image files

## Web Scraping and HTTP
- **Axios**: HTTP client for API requests and web scraping
- **Cheerio**: Server-side DOM manipulation for metadata extraction from web pages

## UI and Styling
- **Radix UI**: Headless component primitives for accessible UI components
- **Tailwind CSS**: Utility-first CSS framework for responsive design
- **Lucide React**: Icon library for consistent iconography

## Development Tools
- **Drizzle Kit**: Database schema migration and management tools
- **React Dropzone**: File upload component with drag-and-drop support
- **Date-fns**: Date manipulation and formatting utilities

## Authentication and Sessions
- **Connect-pg-simple**: PostgreSQL session store for Express sessions
- **Express Session**: Session management middleware (configured but not fully implemented)

## Deployment and Monitoring
- **Replit-specific plugins**: Development banner, cartographer, and runtime error overlay for Replit environment
- **ESBuild**: Fast JavaScript bundler for server-side code compilation