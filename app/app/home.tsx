import { Redirect } from "expo-router";

/** Old landing route. The chat list is the home screen now. */
export default function HomeRedirect() {
  return <Redirect href="/chats" />;
}
