'use client'

import { ToggleButton, ToggleButtonGroup } from '@mui/material'

export const SUBSCRIPTION_LANGUAGES = { 'de-DE': 'Deutsch', 'en-US': 'Englisch' }

export const otherSubscriptionLanguage = (language) => (language === 'en-US' ? 'de-DE' : 'en-US')

const notifySubscriptionsChanged = () => window.dispatchEvent(new Event('usbeetv:subscriptions-changed'))

/** Create a subscription or change its language, then check it right away. */
export async function saveSubscription({ tmdbId, title, language }) {
    const response = await fetch('/api/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tmdbId, title, language }),
    })
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`)
    notifySubscriptionsChanged()
    // The check asks the tracker and can take a while, so it runs in the background
    fetch('/api/subscriptions/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tmdbId }),
    }).then(notifySubscriptionsChanged).catch(error => {
        console.error('Error running subscription check:', error)
    })
}

export const SubscriptionLanguageToggle = ({ value, onChange, disabled = false }) => (
    <ToggleButtonGroup
        size="small"
        exclusive
        value={value}
        disabled={disabled}
        aria-label="Abo-Sprache"
        onChange={(_event, language) => {
            if (language) onChange(language)
        }}
    >
        {Object.entries(SUBSCRIPTION_LANGUAGES).map(([language, label]) => (
            <ToggleButton key={language} value={language} sx={{ px: 1.5, py: 0.25, textTransform: 'none' }}>
                {label}
            </ToggleButton>
        ))}
    </ToggleButtonGroup>
)
