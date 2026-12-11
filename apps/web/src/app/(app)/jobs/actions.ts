"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { isHr } from "@/lib/hr";
import { requireAdmin } from "@/lib/session";
import { createJob, getJob, jobFromForm, updateJob } from "@/server/hr/jobs";

export async function saveJobAction(fd: FormData) {
  if (!isHr()) notFound();
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const parsed = jobFromForm(fd);
  if (!parsed.success) redirect(`${id ? `/jobs/${id}` : "/jobs/new"}?notice=invalid`);
  let jobId = id;
  if (id) {
    if (!(await getJob(getDb(), id))) notFound();
    await updateJob(getDb(), id, parsed.data);
  } else {
    jobId = (await createJob(getDb(), parsed.data, user.email)).id;
  }
  revalidatePath("/", "layout");
  redirect(`/jobs/${jobId}?notice=${parsed.data.status === "open" ? "live" : parsed.data.status === "closed" ? "closed" : "saved"}`);
}
