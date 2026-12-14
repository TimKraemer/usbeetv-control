import { describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { isTorrentComplete } from '@/app/lib/delugeTorrent'
import { createListStore } from '@/app/lib/jsonStore'
import { getAllAiredEpisodes } from '@/app/lib/subscriptionChecker'
import { nextUpgradeStep } from '@/app/lib/episodeUpgrades'
import { episodeKeysInLanguage, isUpgrade, parseSeasonEpisode, sortTorrents } from '@/app/lib/tsApi'

const row = (name, extra = {}) => ({ name, tags: [], isForeign: 0, added: 1, ...extra })

describe('sortTorrents', () => {
    test('Dolby Vision sinks below every other release, whatever its tags', () => {
        const dv = row('Film.2020.German.DL.DV.HDR10.2160p', { tags: ['dl', 'hevc', 'hdr10', 'dts'] })
        const plain = row('Film.2020.German.1080p')
        expect(sortTorrents([dv, plain], { userLanguage: 'de-DE' })[0]).toBe(plain)
    })

    test('language match beats quality', () => {
        const foreign = row('Film.2020.BluRay.2160p', { isForeign: 1, tags: ['hevc', 'hdr10'] })
        const german = row('Film.2020.German.720p')
        expect(sortTorrents([foreign, german], { userLanguage: 'de-DE' })[0]).toBe(german)
    })
})

test('episodeKeysInLanguage counts single episodes per audio language', () => {
    const rows = [
        row('Show.S01E01.1080p.WEB', { isForeign: 1 }),
        row('Show.S01E02.German.DL.1080p', { tags: ['dl'] }),
        row('Show.S01E03.German.1080p'),
        row('Show.S01.German.1080p', { isPack: 1 }),
    ]
    expect([...episodeKeysInLanguage(rows, 'de-DE', 'en')]).toEqual(['1:2', '1:3'])
    expect([...episodeKeysInLanguage(rows, 'en-US', 'en')]).toEqual(['1:1', '1:2'])
    expect(episodeKeysInLanguage(rows, 'en-US', 'ko').size).toBe(0)
})

test('isUpgrade wants a higher rank and no smaller picture', () => {
    const loaded = { name: 'Show.S01E01.German.1080p.WEB.x264', score: 0 }
    expect(isUpgrade(row('Show.S01E01.German.1080p.BluRay.x264'), loaded)).toBe(true)
    expect(isUpgrade(row('Show.S01E01.German.2160p.WEB', { tags: ['2160p', 'hevc', 'hdr10'] }), loaded)).toBe(true)
    expect(isUpgrade(row('Show.S01E01.German.1080p.WEB.x264-OTHER'), loaded)).toBe(false)
    expect(isUpgrade(row('Show.S01E01.German.720p.BluRay.x264'), loaded)).toBe(false)
    expect(isUpgrade(row('Show.S01E01.German.DV.2160p.BluRay', { tags: ['hevc', 'dts'] }), loaded)).toBe(false)
    // A loaded Dolby Vision release goes even for a smaller picture
    expect(isUpgrade(row('Show.S01E01.German.1080p.WEB.x264'), { name: 'Show.S01E01.German.DV.2160p.WEB', score: -99 })).toBe(true)
})

test('nextUpgradeStep follows the new torrent from staging into the library', () => {
    const staging = '/downloads/UPGRADES/'
    expect(nextUpgradeStep(null, staging)).toBe('cancelled')
    expect(nextUpgradeStep({ progress: 40, state: 'Downloading', download_location: '/downloads/UPGRADES' }, staging)).toBe('wait')
    expect(nextUpgradeStep({ progress: 100, state: 'Seeding', download_location: '/downloads/UPGRADES' }, staging)).toBe('move')
    expect(nextUpgradeStep({ progress: 100, state: 'Moving', download_location: '/downloads/UPGRADES' }, staging)).toBe('wait')
    expect(nextUpgradeStep({ progress: 100, state: 'Seeding', save_path: '/downloads/SERIEN' }, staging)).toBe('swap')
})

test('parseSeasonEpisode', () => {
    expect(parseSeasonEpisode('Show.S01E02.German.1080p')).toEqual({ season: 1, episode: 2 })
    expect(parseSeasonEpisode('Show.S03.German.DL.1080p')).toEqual({ season: 3, episode: null })
    expect(parseSeasonEpisode('Film.2020.German.1080p')).toBeNull()
})

test('isTorrentComplete', () => {
    expect(isTorrentComplete(100, 'Seeding')).toBe(true)
    expect(isTorrentComplete(1, 'Paused')).toBe(true)
    // Finished torrent waiting in a full seed queue
    expect(isTorrentComplete(100, 'Queued')).toBe(true)
    expect(isTorrentComplete(100, 'Checking')).toBe(false)
    expect(isTorrentComplete(55, 'Downloading')).toBe(false)
})

test('getAllAiredEpisodes counts past seasons fully and the current one up to the last aired episode', () => {
    const details = {
        last_episode_to_air: { season_number: 2, episode_number: 2 },
        seasons: [
            { season_number: 0, episode_count: 4 },
            { season_number: 1, episode_count: 3 },
            { season_number: 2, episode_count: 10 },
            { season_number: 3, episode_count: 8 },
        ],
    }
    expect(getAllAiredEpisodes(details).map(({ season, episode }) => `${season}:${episode}`))
        .toEqual(['1:1', '1:2', '1:3', '2:1', '2:2'])
    expect(getAllAiredEpisodes({ seasons: details.seasons })).toEqual([])
})

test('a list store never overwrites a file it cannot read', async () => {
    process.env.DATA_DIR = await mkdtemp(path.join(tmpdir(), 'usbeetv-store-'))
    const filePath = path.join(process.env.DATA_DIR, 'items.json')
    const store = createListStore('items.json', 'items')

    await store.update(items => items.push('a'))
    expect(await store.read()).toEqual(['a'])

    await writeFile(filePath, '{"items": [', 'utf8')
    await expect(store.update(items => items.push('b'))).rejects.toThrow()
    expect(await readFile(filePath, 'utf8')).toBe('{"items": [')
})
