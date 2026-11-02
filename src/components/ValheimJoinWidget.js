'use client'

import SportsEsportsIcon from '@mui/icons-material/SportsEsports'
import { Typography } from '@mui/material'

const VALHEIM_SERVER = 'usbeetv.tk22.de:2456'
// 892970 = Valheim app id; Steam starts the game with "+connect <server>"
const JOIN_URL = `steam://run/892970//+connect%20${VALHEIM_SERVER}/`

export const ValheimJoinWidget = () => (
    <div className="mt-4 px-4 hidden md:block">
        <a
            href={JOIN_URL}
            className="flex items-center gap-2 bg-white/5 rounded-lg border border-gray-600 p-3 hover:bg-white/10 transition-colors"
        >
            <SportsEsportsIcon className="text-amber-400" />
            <div className="min-w-0">
                <Typography variant="body2" className="text-white font-medium">
                    Valheim Server joinen
                </Typography>
                <Typography variant="caption" color="textSecondary">
                    {VALHEIM_SERVER} · startet Steam
                </Typography>
            </div>
        </a>
    </div>
)
