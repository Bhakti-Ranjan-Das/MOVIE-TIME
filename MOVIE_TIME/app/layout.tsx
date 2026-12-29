import type {Metadata} from "next";
export const metadata:Metadata={title:"MOVIE TIME — Movies, Series & Reviews",description:"Your personal cinema library, saved to your account."};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="en"><body>{children}</body></html>}
