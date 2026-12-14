import { beforeEach, expect, mock, test } from 'bun:test'
import * as realDeluge from '@/app/lib/delugeTorrent'
import * as realJellyfin from '@/app/lib/jellyfinApi'
import * as realStore from '@/app/lib/subscriptionStore'

// Deluge, Jellyfin and the subscription file are replaced by the small state below.
// Everything not listed stays real, because module mocks live on in the other test files.
const calls = []
let jellyfin // { folders: [Series items], listedFolders: Set of folder names with the episode, scanSkipped }
let subscriptions

mock.module('@/app/lib/delugeTorrent', () => ({
    ...realDeluge,
    removeTorrent: async (_session, hash, removeData) => calls.push(`deluge-remove ${hash} data=${removeData}`),
}))
mock.module('@/app/lib/jellyfinApi', () => ({
    ...realJellyfin,
    invalidateLibraryCache: () => {},
    getLibraryItems: async () => jellyfin.folders,
    seriesFolderHasEpisode: async folder => jellyfin.listedFolders.has(folder.Path.split('/').pop()),
    triggerLibraryScan: async () => ({ skipped: jellyfin.scanSkipped }),
    deleteLibraryItem: async id => calls.push(`jellyfin-delete ${id}`),
}))
mock.module('@/app/lib/subscriptionStore', () => ({
    ...realStore,
    getSubscriptions: async () => structuredClone(subscriptions),
    updateDownloadedEpisode: async (tmdbId, season, episode, change) => {
        const entry = subscriptions.find(sub => sub.tmdbId === tmdbId)
            ?.downloaded.find(item => item.season === season && item.episode === episode)
        if (entry) change(entry)
    },
}))

const { advanceUpgrades } = await import('@/app/lib/episodeUpgrades')

const folder = (id, name) => ({ Id: id, Path: `/volume3/SERIEN/${name}`, ProviderIds: { Tmdb: '7' } })
const seeding = name => ({ progress: 100, state: 'Seeding', name, download_location: '/downloads/SERIEN' })
const torrents = { oldhash: seeding('Show.S01E01.WEB'), newhash: seeding('Show.S01E01.BluRay') }
const entry = () => subscriptions[0].downloaded[0]

beforeEach(() => {
    process.env.TV_UPGRADE_STAGING_PATH = '/downloads/UPGRADES'
    calls.length = 0
    jellyfin = {
        folders: [folder('old-id', 'Show.S01E01.WEB'), folder('new-id', 'Show.S01E01.BluRay')],
        listedFolders: new Set(['Show.S01E01.WEB']),
        scanSkipped: true,
    }
    subscriptions = [{
        tmdbId: 7,
        title: 'Show',
        downloaded: [{
            season: 1,
            episode: 1,
            torrentId: 1,
            torrentName: 'Show.S01E01.WEB',
            hash: 'oldhash',
            score: 0,
            upgrade: { torrentId: 2, torrentName: 'Show.S01E01.BluRay', hash: 'newhash', score: 1 },
        }],
    }]
})

test('the old release stays until Jellyfin lists the new one', async () => {
    await advanceUpgrades('session', torrents)
    expect(calls).toEqual([])
    expect(entry().upgrade.hash).toBe('newhash')

    jellyfin.listedFolders.add('Show.S01E01.BluRay')
    await advanceUpgrades('session', torrents)
    expect(calls).toEqual(['jellyfin-delete old-id', 'deluge-remove oldhash data=true'])
    expect(entry()).toMatchObject({ torrentId: 2, torrentName: 'Show.S01E01.BluRay', hash: 'newhash', score: 1 })
    expect(entry().upgrade).toBeUndefined()
})

test('a torrent missing from Deluge is only dropped after three runs, and nothing is deleted', async () => {
    const withoutNew = { oldhash: torrents.oldhash }
    await advanceUpgrades('session', withoutNew)
    await advanceUpgrades('session', withoutNew)
    expect(entry().upgrade.missed).toBe(2)

    // Back after a Deluge restart: the count starts over
    await advanceUpgrades('session', torrents)
    expect(entry().upgrade.missed).toBeUndefined()

    for (let run = 0; run < 3; run++) await advanceUpgrades('session', withoutNew)
    expect(entry().upgrade).toBeUndefined()
    expect(entry().upgradeSkipped).toBe(2)
    expect(calls).toEqual([])
})
