export type PushToken = {
  [device_id: string]: {
    expo_push_token: string;
    device_native_token: string;
  };
};
