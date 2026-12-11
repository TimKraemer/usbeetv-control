'use client'
import {
    SUBSCRIPTION_LANGUAGES,
    SubscriptionLanguageToggle,
    otherSubscriptionLanguage,
    saveSubscription,
} from '@/components/ui/SubscriptionLanguageToggle'
import { formatBytes } from '@/utils/formatters'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import DownloadIcon from '@mui/icons-material/Download'
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive'
import WarningIcon from '@mui/icons-material/Warning'
import {
    Alert,
    Box,
    Button,
    Checkbox,
    Chip,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    Grid,
    Switch,
    Tooltip,
    Typography
} from "@mui/material"
import { useCallback, useEffect, useState } from 'react'

export const SeasonSelectionDialog = ({
    open,
    onClose,
    tmdbId,
    showName,
    language,
    onDownloadComplete
}) => {
    const [seasons, setSeasons] = useState([])
    const [showInfo, setShowInfo] = useState(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [selectedSeasons, setSelectedSeasons] = useState([])
    const [downloading, setDownloading] = useState(false)
    const [downloadResults, setDownloadResults] = useState([])
    const [languageWarning, setLanguageWarning] = useState(null)
    const [showLanguageDialog, setShowLanguageDialog] = useState(false)
    const [showSlowServerWarning, setShowSlowServerWarning] = useState(false)
    const [showSlowDownloadWarning, setShowSlowDownloadWarning] = useState(false)
    const [isSubscribed, setIsSubscribed] = useState(false)
    const [subscriptionLoading, setSubscriptionLoading] = useState(false)
    // Language of the existing subscription or the one picked here; the browser language until then
    const [pickedLanguage, setPickedLanguage] = useState(null)
    const subscriptionLanguage = pickedLanguage ?? language

    const fetchSeasons = useCallback(async () => {
        setLoading(true)
        setError(null)
        setShowSlowServerWarning(false)

        // Show warning after 5 seconds if still loading
        const slowServerTimer = setTimeout(() => {
            setShowSlowServerWarning(true)
        }, 5000)

        try {
            const response = await fetch(`/api/download/seasons?tmdbId=${tmdbId}&language=${language}`)
            const data = await response.json().catch(() => ({}))
            if (!response.ok) {
                throw new Error(data.error || `HTTP error! status: ${response.status}`)
            }
            const loadedSeasons = Array.isArray(data.seasons) ? data.seasons : []
            setSeasons(loadedSeasons)
            setShowInfo(data.showInfo || null)

            // Pre-select only the next missing season that has a torrent available
            const firstMissingSeason = loadedSeasons
                .filter(season => season.isMissing && season.hasTorrent)
                .map(season => season.seasonNumber)[0]
            setSelectedSeasons(firstMissingSeason !== undefined ? [firstMissingSeason] : [])
        } catch (error) {
            console.error('Error fetching seasons:', error)
            setError(error.message)
        } finally {
            clearTimeout(slowServerTimer)
            setLoading(false)
            setShowSlowServerWarning(false)
        }
    }, [tmdbId, language])

    const fetchSubscriptionStatus = useCallback(async () => {
        try {
            const response = await fetch('/api/subscriptions')
            if (!response.ok) return
            const data = await response.json()
            const subscription = (data.subscriptions || []).find(
                sub => String(sub.tmdbId) === String(tmdbId)
            )
            setIsSubscribed(!!subscription?.active)
            setPickedLanguage(subscription?.active ? subscription.language : null)
        } catch (error) {
            console.error('Error fetching subscription status:', error)
        }
    }, [tmdbId])

    useEffect(() => {
        if (open && tmdbId) {
            fetchSeasons()
            fetchSubscriptionStatus()
        }
    }, [open, tmdbId, fetchSeasons, fetchSubscriptionStatus])

    const handleSubscriptionToggle = async () => {
        const nextSubscribed = !isSubscribed
        setSubscriptionLoading(true)
        try {
            if (nextSubscribed) {
                await saveSubscription({ tmdbId, title: showName, language: subscriptionLanguage })
            } else {
                const response = await fetch(`/api/subscriptions?tmdbId=${tmdbId}`, {
                    method: 'DELETE',
                })
                if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`)
                window.dispatchEvent(new Event('usbeetv:subscriptions-changed'))
            }
            setIsSubscribed(nextSubscribed)
        } catch (error) {
            console.error('Error updating subscription:', error)
        } finally {
            setSubscriptionLoading(false)
        }
    }

    const handleSubscriptionLanguageChange = async (nextLanguage) => {
        const previousLanguage = pickedLanguage
        setPickedLanguage(nextLanguage)
        if (!isSubscribed) return
        setSubscriptionLoading(true)
        try {
            await saveSubscription({ tmdbId, title: showName, language: nextLanguage })
        } catch (error) {
            console.error('Error changing subscription language:', error)
            setPickedLanguage(previousLanguage)
        } finally {
            setSubscriptionLoading(false)
        }
    }

    /** Which single episodes the subscription would load for a season, or why it loads none. */
    const episodeHint = (season) => {
        const plural = (count) => `${count} Einzelfolge${count !== 1 ? 'n' : ''}`
        const otherLanguage = otherSubscriptionLanguage(subscriptionLanguage)
        const ownCount = season.episodeCounts?.[subscriptionLanguage] || 0
        const otherCount = season.episodeCounts?.[otherLanguage] || 0
        if (ownCount > 0) {
            return {
                className: 'text-purple-300',
                text: `${plural(ownCount)} auf ${SUBSCRIPTION_LANGUAGES[subscriptionLanguage]} verfügbar (Abo lädt automatisch)`,
            }
        }
        if (otherCount > 0) {
            return {
                className: 'text-amber-300',
                text: `${plural(otherCount)} nur auf ${SUBSCRIPTION_LANGUAGES[otherLanguage]} verfügbar. Das Abo lädt sie erst, wenn es auf ${SUBSCRIPTION_LANGUAGES[otherLanguage]} steht.`,
            }
        }
        return null
    }

    const handleSeasonToggle = (seasonNumber) => {
        setSelectedSeasons(prev =>
            prev.includes(seasonNumber)
                ? prev.filter(s => s !== seasonNumber)
                : [...prev, seasonNumber]
        )
    }

    const handleDownload = async () => {
        if (selectedSeasons.length === 0) return

        setDownloading(true)
        setDownloadResults([])
        setLanguageWarning(null)
        setShowSlowDownloadWarning(false)

        // Show warning after 5 seconds if still downloading
        const slowDownloadTimer = setTimeout(() => {
            setShowSlowDownloadWarning(true)
        }, 5000)

        try {
            const response = await fetch('/api/download/seasons/download', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    tmdbId,
                    selectedSeasons,
                    language,
                    force: false
                })
            })

            const data = await response.json()

            if (data.languageWarning) {
                setLanguageWarning(data.languageWarning)
                setShowLanguageDialog(true)
                setDownloading(false)
                return
            }

            if (data.error) {
                setError(data.error)
                setDownloading(false)
                return
            }

            setDownloadResults(data.results)
            if (onDownloadComplete) {
                onDownloadComplete(data.results)
            }
            onClose()
        } catch (error) {
            console.error('Error downloading seasons:', error)
            setError(error.message)
        } finally {
            clearTimeout(slowDownloadTimer)
            setDownloading(false)
            setShowSlowDownloadWarning(false)
        }
    }

    const handleLanguageConfirm = async () => {
        setShowLanguageDialog(false)
        setDownloading(true)
        setShowSlowDownloadWarning(false)

        // Show warning after 5 seconds if still downloading
        const slowDownloadTimer = setTimeout(() => {
            setShowSlowDownloadWarning(true)
        }, 5000)

        try {
            const response = await fetch('/api/download/seasons/download', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    tmdbId,
                    selectedSeasons,
                    language,
                    force: true
                })
            })

            const data = await response.json()

            if (data.error) {
                setError(data.error)
                setDownloading(false)
                return
            }

            setDownloadResults(data.results)
            if (onDownloadComplete) {
                onDownloadComplete(data.results)
            }
            onClose()
        } catch (error) {
            console.error('Error downloading seasons:', error)
            setError(error.message)
        } finally {
            clearTimeout(slowDownloadTimer)
            setDownloading(false)
            setShowSlowDownloadWarning(false)
        }
    }

    const handleLanguageCancel = () => {
        setShowLanguageDialog(false)
        setLanguageWarning(null)
    }

    const getSeasonStatusIcon = (season) => {
        if (season.existsInLibrary) {
            return <CheckCircleIcon className="text-green-500" />
        }
        if (season.hasTorrent) {
            return <DownloadIcon className="text-blue-500" />
        }
        return <WarningIcon className="text-gray-400" />
    }

    const getSeasonStatusText = (season) => {
        if (season.existsInLibrary) {
            return 'In Bibliothek'
        }
        if (season.hasTorrent) {
            return 'Verfügbar'
        }
        return 'Nicht verfügbar'
    }

    const getSeasonStatusColor = (season) => {
        if (season.existsInLibrary) {
            return 'success'
        }
        if (season.hasTorrent) {
            return 'primary'
        }
        return 'default'
    }

    const availableSeasons = seasons.filter(season => season.hasTorrent)
    const missingSeasons = seasons.filter(season => season.isMissing && season.hasTorrent)

    return (
        <>
            <Dialog
                open={open}
                onClose={onClose}
                maxWidth="md"
                fullWidth
                slotProps={{
                    paper: {
                        className: "bg-gray-900 text-white"
                    }
                }}
            >
                <DialogTitle className="text-white">
                    <Typography component="span" variant="h6" className="text-white">
                        {showName} - Staffeln auswählen
                    </Typography>
                    {showInfo && (
                        <Typography variant="body2" className="text-gray-400 mt-2">
                            {showInfo.totalSeasons} Staffel{showInfo.totalSeasons !== 1 ? 'n' : ''}
                        </Typography>
                    )}
                </DialogTitle>

                <DialogContent>
                    {loading && (
                        <Box className="flex flex-col justify-center items-center py-8 gap-4">
                            <CircularProgress />
                            {showSlowServerWarning && (
                                <Alert severity="info" className="mt-4">
                                    Der Torrent-Server scheint gerade überlastet zu sein. Es werden automatisch bis zu 3 Versuche unternommen (je 1 Minute Timeout)...
                                </Alert>
                            )}
                        </Box>
                    )}

                    {error && (
                        <Alert severity="error" className="mb-4">
                            {error}
                        </Alert>
                    )}

                    {!loading && !error && (
                        <>
                            {missingSeasons.length > 0 && (
                                <Alert severity="info" className="mb-4">
                                    {missingSeasons.length} Staffel{missingSeasons.length !== 1 ? 'n' : ''} fehlt in der Bibliothek. Die nächste fehlende Staffel wurde vorausgewählt.
                                </Alert>
                            )}

                            {showInfo && !showInfo.isEnded && (
                                <Box className="mb-4 p-3 rounded-lg border border-purple-500 bg-purple-900/20 flex flex-wrap items-center justify-between gap-3">
                                    <Box className="flex items-center gap-2 min-w-0">
                                        <NotificationsActiveIcon className="text-purple-400" />
                                        <Box className="min-w-0">
                                            <Typography variant="body2" className="text-white font-medium">
                                                Serie abonnieren
                                            </Typography>
                                            <Typography variant="caption" className="text-gray-400">
                                                Lädt neue Folgen automatisch, sobald es sie auf {SUBSCRIPTION_LANGUAGES[subscriptionLanguage]} gibt
                                            </Typography>
                                        </Box>
                                    </Box>
                                    <Box className="flex items-center gap-3">
                                        <SubscriptionLanguageToggle
                                            value={subscriptionLanguage}
                                            onChange={handleSubscriptionLanguageChange}
                                            disabled={subscriptionLoading}
                                        />
                                        <FormControlLabel
                                            control={
                                                <Switch
                                                    checked={isSubscribed}
                                                    onChange={handleSubscriptionToggle}
                                                    disabled={subscriptionLoading}
                                                    color="secondary"
                                                />
                                            }
                                            label={isSubscribed ? 'Aktiv' : 'Aus'}
                                            className="text-white m-0"
                                        />
                                    </Box>
                                </Box>
                            )}

                            <Grid container spacing={2}>
                                {seasons.map((season) => (
                                    <Grid size={{ xs: 12, sm: 6, md: 4 }} key={season.seasonNumber}>
                                        <Box className={`p-4 border rounded-lg ${season.existsInLibrary
                                            ? 'border-green-500 bg-green-900/20'
                                            : season.hasTorrent
                                                ? 'border-blue-500 bg-blue-900/20'
                                                : 'border-gray-600 bg-gray-800'
                                            }`}>
                                            <Box className="flex items-center justify-between gap-2">
                                                <Typography variant="h6" className="text-white">
                                                    Staffel {season.seasonNumber}
                                                </Typography>
                                                {getSeasonStatusIcon(season)}
                                            </Box>

                                            <Typography variant="body2" className="text-gray-400">
                                                {season.episodeCount} Episode{season.episodeCount !== 1 ? 'n' : ''}
                                            </Typography>

                                            {!season.hasTorrent && episodeHint(season) && (
                                                <Typography variant="caption" className={`${episodeHint(season).className} block mt-1`}>
                                                    {episodeHint(season).text}
                                                </Typography>
                                            )}

                                            <Box className="flex flex-wrap gap-1 mt-2">
                                                <Chip
                                                    label={getSeasonStatusText(season)}
                                                    color={getSeasonStatusColor(season)}
                                                    size="small"
                                                />
                                                {season.torrentInfo?.dolbyVision && (
                                                    <Tooltip title="Es gibt nur ein Dolby-Vision-Release. Die Wiedergabe funktioniert auf vielen Geräten nicht richtig.">
                                                        <Chip
                                                            label="Nur Dolby Vision"
                                                            color="warning"
                                                            size="small"
                                                            variant="outlined"
                                                        />
                                                    </Tooltip>
                                                )}
                                            </Box>

                                            {season.hasTorrent && !season.existsInLibrary && (
                                                <FormControlLabel
                                                    control={
                                                        <Checkbox
                                                            checked={selectedSeasons.includes(season.seasonNumber)}
                                                            onChange={() => handleSeasonToggle(season.seasonNumber)}
                                                            className="text-blue-500"
                                                        />
                                                    }
                                                    label="Laden"
                                                    className="text-white"
                                                />
                                            )}
                                        </Box>
                                    </Grid>
                                ))}
                            </Grid>

                            {downloadResults.length > 0 && (
                                <Box className="mt-4">
                                    <Typography variant="h6" className="text-white mb-2">
                                        Download Ergebnisse:
                                    </Typography>
                                    {downloadResults.map((result) => (
                                        <Alert
                                            key={`${result.seasonNumber}-${result.success ? 'success' : 'error'}`}
                                            severity={result.success ? 'success' : 'error'}
                                            className="mb-2"
                                        >
                                            Staffel {result.seasonNumber}: {result.success ? 'Erfolgreich gestartet' : result.error}
                                        </Alert>
                                    ))}
                                </Box>
                            )}
                        </>
                    )}
                </DialogContent>

                <DialogActions className="p-4 flex-col items-stretch gap-2">
                    {showSlowDownloadWarning && downloading && (
                        <Alert severity="info" className="w-full">
                            Der Torrent-Server scheint gerade überlastet zu sein. Es werden automatisch bis zu 3 Versuche unternommen (je 1 Minute Timeout)...
                        </Alert>
                    )}
                    <Box className="flex justify-end gap-2">
                        <Button onClick={onClose} className="text-white">
                            Schließen
                        </Button>
                        <Button
                            onClick={handleDownload}
                            disabled={selectedSeasons.length === 0 || downloading}
                            variant="contained"
                            className="bg-blue-600 hover:bg-blue-700"
                        >
                            {downloading ? (
                                <>
                                    <CircularProgress size={16} className="mr-2" />
                                    Lade herunter...
                                </>
                            ) : (
                                `${selectedSeasons.length} Staffel${selectedSeasons.length !== 1 ? 'n' : ''} laden`
                            )}
                        </Button>
                    </Box>
                </DialogActions>
            </Dialog>

            {/* Language Warning Dialog */}
            <Dialog open={showLanguageDialog} onClose={handleLanguageCancel}>
                <DialogContent>
                    <Alert severity="warning" className="mb-4">
                        {languageWarning}
                    </Alert>
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleLanguageCancel} color="primary">
                        Abbrechen
                    </Button>
                    <Button onClick={handleLanguageConfirm} color="warning" variant="contained">
                        Trotzdem herunterladen
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    )
} 