export const MAX_LEAD_MINUTES = 60;

/** What one wake-up shows on the device that asked. */
export interface ClassAlert {
   title: string;
   body: string;
   /** After this the notification says nothing useful any more. */
   expiresAt: number;
   /** The class a click opens. */
   classId?: string;
}

export interface ClassAlertRequest {
   subscription: unknown;
   leadMinutes: number;
   /** The class start a wake-up was about. A page that only plans leaves it out. */
   start?: number;
}

export interface ClassAlertResponse {
   /** Null when OSIRIS answered but can't tell what happened to the class. */
   alert: ClassAlert | null;
   isPlanned: boolean;
}

export interface ClassAlertSettings {
   /** What a browser subscribes with, or null where the server can't send alerts to a closed app. */
   publicKey: string | null;
}
