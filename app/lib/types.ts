export type Me = {
  internalId: string;
  username: string | null;
  phoneE164: string | null;
  googleEmail: string | null;
  linked: {
    google: boolean;
    apple: boolean;
    phone: boolean;
  };
  configured: {
    google: boolean;
    apple: boolean;
  };
};

export type ContactRelation = "none" | "outgoing_pending" | "incoming_pending" | "connected";

export type SearchResult = {
  username: string;
  relation: ContactRelation;
  peerId?: string;
  chatId?: string;
};

export type IncomingContactRequest = {
  id: string;
  fromUsername: string;
  createdAt: string;
};

export type ChatListItem = {
  chatId: string;
  peerId: string;
  peerUsername: string;
  blocked: boolean;
};

export type BlockedUser = {
  username: string;
};

export type GroupRole = "owner" | "member";

export type GroupListItem = {
  groupId: string;
  name: string;
  role: GroupRole;
  memberCount: number;
};

export type GroupMember = {
  userId: string;
  username: string;
  role: GroupRole;
};

export type GroupDetail = {
  groupId: string;
  name: string;
  myRole: GroupRole;
  members: GroupMember[];
};

export type IncomingGroupInvite = {
  id: string;
  groupId: string;
  groupName: string;
  fromUsername: string;
  createdAt: string;
};
