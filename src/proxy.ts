import { withAuth } from "next-auth/middleware";

export default withAuth({ pages: { signIn: "/login" }, secret: process.env.NEXTAUTH_SECRET });
export const config = { matcher: ["/((?!api/|login|uploads/|_next/|favicon.ico|.*\\.(?:png|jpe?g|webp|svg|ico)$).*)"] };
