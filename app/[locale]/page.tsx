"use client"

import { IconArrowRight } from "@tabler/icons-react"
import Link from "next/link"

export default function HomePage() {
  return (
    <div className="flex size-full flex-col items-center justify-center">
      <div className="text-5xl font-extrabold tracking-tight">Adcraft AI</div>

      <Link
        className="mt-6 flex w-[200px] items-center justify-center rounded-md bg-blue-600 p-2.5 font-semibold text-white shadow-sm transition hover:bg-blue-700"
        href="/login"
      >
        Start Chatting
        <IconArrowRight className="ml-1" size={20} />
      </Link>
    </div>
  )
}
