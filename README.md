# USBee TV Control

A Next.js application for managing movie and TV show downloads to USBee TV, with automatic Jellyfin library scanning.

## Features

- **Search & Download**: Search for movies and TV shows using TMDB API
- **TV Show Season Selection**: Select specific seasons to download for TV shows with visual feedback on library status
- **Automatic Library Scanning**: Automatically triggers Jellyfin library scans when downloads complete
- **Manual Library Scanning**: Manual trigger for Jellyfin library scans via UI
- **Progress Tracking**: Real-time download progress monitoring
- **Multi-language Support**: German and English interface
- **Disk Space Monitoring**: Real-time storage space monitoring

## Getting Started

First, run the development server:

```bash
bun dev
# or
npm run dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Environment Variables

Create a `.env` file (see `sample.env`) with the following variables:

```env
# Torrent Syndikat API (APIv2: base URL ends in /v2, key needs v2 permission)
TS_API2_URL=
TS_API2_KEY=
# Legacy v1 values are still accepted as fallback
TS_API_URL=
TS_API_KEY=

# TMDB API
TMDB_API_KEY=

# Deluge Configuration
DELUGE_HOST=
DELUGE_PORT="8112"
DELUGE_PASSWORD=

# Download Paths
MOVIE_DOWNLOAD_PATH=
TV_DOWNLOAD_PATH=

# Jellyfin Configuration
JELLYFIN_API_KEY=
JELLYFIN_HOST=
JELLYFIN_PORT=

# Synology Configuration
SYNOLOGY_HOST="192.168.80.4"
SYNOLOGY_PORT="5001"
SYNOLOGY_USERNAME="tk"
SYNOLOGY_PASSWORD=
SYNOLOGY_VOLUME="volume_3"

# Series subscriptions and download watcher (persistent data lives in DATA_DIR)
DATA_DIR="./data"
SUBSCRIPTION_CHECK_INTERVAL_MINUTES="30"
DOWNLOAD_WATCH_INTERVAL_SECONDS="60"
LIBRARY_SCAN_COOLDOWN_SECONDS="300"

# Subscription upgrades: a folder as Deluge sees it, outside every Jellyfin library and on the
# same volume as TV_DOWNLOAD_PATH. A better release of an episode downloads there, is moved into
# the library when complete, and the old release is deleted once Jellyfin lists the new one.
# Better releases are searched once a day. Empty = upgrades off
TV_UPGRADE_STAGING_PATH=

# Optional HTTP basic auth for the whole app ("user:password"), off when empty
APP_BASIC_AUTH=
```

## TV Show Season Selection

The application now provides an enhanced experience for downloading TV shows:

### Season Selection Dialog
- **Visual Status**: Each season shows its current status (in library, available for download, or not available)
- **Smart Pre-selection**: Missing seasons with available torrents are automatically pre-selected
- **Detailed Information**: Shows episode count, file size, seeders, and torrent quality information
- **Flexible Selection**: Users can select any combination of available seasons

### Library Integration
- **Real-time Status**: Checks Jellyfin library to determine which seasons already exist
- **Missing Season Detection**: Automatically identifies seasons that need to be downloaded
- **Complete Series Support**: Handles both ongoing and completed TV series

### Download Process
- **Batch Downloads**: Downloads multiple selected seasons simultaneously
- **Language Validation**: Checks language availability and warns users about potential language mismatches
- **Dolby Vision Avoidance**: Releases tagged or named as Dolby Vision (DV, DoVi) rank far below every other release and are only picked when no alternative exists; the season dialog marks such seasons with "Nur Dolby Vision"
- **Progress Tracking**: Shows download progress for each season
- **Error Handling**: Provides detailed feedback for failed downloads

## Jellyfin Library Scanning

The application automatically triggers Jellyfin library scans when downloads complete. This ensures that newly downloaded content is immediately available in Jellyfin.

### Automatic Scanning
- Triggered automatically when a torrent download reaches 100% completion
- Scans all Jellyfin libraries to detect new content
- No user intervention required

### Manual Scanning
- Use the "Bibliothek scannen" button in the mobile widgets section
- Useful for forcing a scan when automatic scanning fails
- Provides feedback on scan success/failure

## API Endpoints

- `/api/search` - Search for movies and TV shows
- `/api/download` - Download torrents (movies only)
- `/api/download/seasons` - Get available seasons for TV show selection
- `/api/download/seasons/download` - Download selected TV show seasons
- `/api/progress` - Get download progress (triggers auto-scan on completion)
- `/api/library/scan` - Manual library scan trigger
- `/api/library/movies` - Check if movie exists in Jellyfin
- `/api/library/tvshows` - Check if TV show exists in Jellyfin
- `/api/disk-space` - Get storage information

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
