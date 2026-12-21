import { User } from "./user.model.js";

export async function getUserNameById(userId: string): Promise<string | undefined> {
  const user = await User.findById(userId).select("name").lean();
  return user?.name;
}

export { default as authRoutes } from "./auth.routes.js";
