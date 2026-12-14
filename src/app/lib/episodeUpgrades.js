import path from 'node:path'
import {
    TORRENT_STATUS_KEYS,
    findTorrentStatus,
    getTorrentStatus,
    isTorrentComplete,
    moveStorage,
    removeTorrent,
} from '@/app/lib/delugeTorrent'
import {
    deleteLibraryItem,
    getLibraryItems,
    invalidateLibraryCache,
    seriesFolderHasEpisode,
    triggerLibraryScan,
} from '@/app/lib/jellyfinApi'
import { getSubscriptions, updateDownloadedEpisode } from '@/app/lib/subscriptionStore'

const MOVE_POLLS = 10 // one per second: staging and library share a volume, so the move is a rename
const SCAN_POLLS = 10 // one every 5 seconds, then the next watcher run looks again
// After a restart Deluge answers with an empty or partial list for a moment, so one miss is not a cancel
const MISSES_UNTIL_DROPPED = 3

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const cleanPath = value => String(value || '').replace(/\/+$/, '')

/**
 * Folder (as Deluge sees it) outside every Jellyfin library. A better release
 * downloads there, so no library scan lists the episode twice or half-loaded.
 * Upgrades are off while this is not set.
 */
export function getUpgradeStagingPath() {
    return cleanPath(process.env.TV_UPGRADE_STAGING_PATH) || null
}

const seriesFolderName = item => path.posix.basename(item.Path || '')

/** The Jellyfin folder of a loaded release. The TMDB id makes sure Jellyfin counts it to this series. */
export function findSeriesFolder(items, folderName, tmdbId) {
    return items.find(item =>
        seriesFolderName(item) === folderName && String(item.ProviderIds?.Tmdb) === String(tmdbId)
    )
}

// A stuck upgrade is looked at every minute; say why once, not every time
const warned = new Set()
function warnOnce(key, message) {
    if (warned.has(key)) return
    warned.add(key)
    console.warn(message)
}

/** What to do next for a pending upgrade, from what Deluge reports about the new torrent. */
export function nextUpgradeStep(status, stagingPath) {
    if (!status) return 'cancelled'
    if (status.state === 'Moving' || !isTorrentComplete(status.progress, status.state)) return 'wait'
    return cleanPath(status.download_location || status.save_path) === cleanPath(stagingPath) ? 'move' : 'swap'
}

async function jellyfinListsEpisode(folderName, season, episode) {
    invalidateLibraryCache()
    const folder = (await getLibraryItems('Series')).find(item => seriesFolderName(item) === folderName)
    return folder ? seriesFolderHasEpisode(folder, season, episode) : false
}

/**
 * One step of the swap. Every step looks at Deluge and Jellyfin again, so a
 * run that stops halfway is simply continued by the next one. The order keeps
 * the episode playable throughout: the old release is only deleted once
 * Jellyfin lists the new one.
 */
async function advanceUpgrade(sessionId, torrents, subscription, entry) {
    const { tmdbId } = subscription
    const { season, episode, upgrade } = entry
    const label = `${subscription.title || tmdbId} S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`
    const stagingPath = getUpgradeStagingPath()

    let status = findTorrentStatus(torrents, upgrade.hash)
    let step = nextUpgradeStep(status, stagingPath)

    if (status?.state === 'Error') {
        warnOnce(`${upgrade.hash}:error`, `[Upgrades] ${label}: ${upgrade.torrentName} is in state Error in Deluge, can it write to ${stagingPath}?`)
    }
    if (status && upgrade.missed) {
        await updateDownloadedEpisode(tmdbId, season, episode, item => {
            if (item.upgrade) delete item.upgrade.missed
        })
    }

    if (step === 'move') {
        await moveStorage(sessionId, [upgrade.hash], process.env.TV_DOWNLOAD_PATH)
        for (let poll = 0; poll < MOVE_POLLS && step !== 'swap' && step !== 'cancelled'; poll++) {
            await sleep(1000)
            status = await getTorrentStatus(sessionId, upgrade.hash, TORRENT_STATUS_KEYS)
            step = nextUpgradeStep(status, stagingPath)
        }
        if (step === 'swap') console.log(`[Upgrades] ${label}: moved ${status.name} into the library`)
        else warnOnce(`${upgrade.hash}:move`, `[Upgrades] ${label}: moving ${upgrade.torrentName} to ${process.env.TV_DOWNLOAD_PATH} has not finished, trying again`)
    }

    if (step === 'cancelled') {
        const missed = (upgrade.missed || 0) + 1
        await updateDownloadedEpisode(tmdbId, season, episode, item => {
            if (!item.upgrade) return
            if (missed < MISSES_UNTIL_DROPPED) {
                item.upgrade.missed = missed
                return
            }
            // Removed in Deluge by hand: remember the release, or the next check would load it again
            item.upgradeSkipped = upgrade.torrentId
            delete item.upgrade
        })
        if (missed >= MISSES_UNTIL_DROPPED) {
            console.log(`[Upgrades] ${label}: ${upgrade.torrentName} is gone from Deluge, upgrade dropped`)
        }
        return
    }
    if (step !== 'swap') return

    let listed = await jellyfinListsEpisode(status.name, season, episode)
    if (!listed && !upgrade.scanned) {
        const scan = await triggerLibraryScan()
        if (scan.skipped) return
        await updateDownloadedEpisode(tmdbId, season, episode, item => {
            if (item.upgrade) item.upgrade.scanned = true
        })
        for (let poll = 0; poll < SCAN_POLLS && !listed; poll++) {
            await sleep(5000)
            listed = await jellyfinListsEpisode(status.name, season, episode)
        }
        if (!listed) console.warn(`[Upgrades] ${label}: Jellyfin does not list ${status.name} yet, the old release stays until it does`)
    }
    if (!listed) return

    const oldHash = entry.hash || Object.keys(torrents).find(hash => torrents[hash].name === entry.torrentName)
    const oldStatus = oldHash ? findTorrentStatus(torrents, oldHash) : null
    const oldFolderName = oldStatus?.name || entry.torrentName
    if (!oldFolderName || oldFolderName === status.name) {
        console.error(`[Upgrades] ${label}: old and new release share the folder ${status.name}, nothing deleted`)
        return
    }

    // Deleting the series folder item removes the folder with Jellyfin's artwork; Deluge alone would leave it behind
    const oldFolder = findSeriesFolder(await getLibraryItems('Series'), oldFolderName, tmdbId)
    if (oldFolder) await deleteLibraryItem(oldFolder.Id)
    if (oldStatus && String(oldHash).toLowerCase() !== upgrade.hash) await removeTorrent(sessionId, oldHash, true)

    await updateDownloadedEpisode(tmdbId, season, episode, item => {
        Object.assign(item, {
            torrentId: upgrade.torrentId,
            torrentName: upgrade.torrentName,
            hash: upgrade.hash,
            score: upgrade.score,
            at: new Date().toISOString(),
        })
        delete item.upgrade
    })
    console.log(`[Upgrades] ${label}: replaced ${oldFolderName} with ${status.name}`)
}

/** Move every pending upgrade one step further. `torrents` is the status of all Deluge torrents. */
export async function advanceUpgrades(sessionId, torrents) {
    for (const subscription of await getSubscriptions()) {
        for (const entry of subscription.downloaded || []) {
            if (!entry.upgrade) continue
            try {
                await advanceUpgrade(sessionId, torrents, subscription, entry)
            } catch (error) {
                console.error(`[Upgrades] ${subscription.title || subscription.tmdbId} S${entry.season}E${entry.episode}: ${error.message}`)
            }
        }
    }
}
