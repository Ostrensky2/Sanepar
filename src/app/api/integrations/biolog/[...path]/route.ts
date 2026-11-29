import { biologHandler } from "@/lib/integrations/biolog/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = biologHandler;
export const POST = biologHandler;
