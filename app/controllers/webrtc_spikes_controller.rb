# Throwaway spike page: tests whether a direct WebRTC data channel between a "host" (stands in for
# the operator) and "peers" (stand in for projector/musician screens) keeps working on the church
# WiFi after the internet connection drops. The server is only used to introduce the devices
# (WebrtcSpikeChannel). Public, no sign-in, touches no church data. Remove once the spike is done.
class WebrtcSpikesController < ApplicationController
  skip_before_action :set_current_user, raise: false
  layout false

  def show
    @room = WebrtcSpikeChannel.valid_room(params[:room])
    @role = params[:role] == "host" ? "host" : "peer"
    @stun = params[:stun] == "1"
    @new_room = SecureRandom.alphanumeric(8).downcase
    @join_url = webrtc_spike_url(room: @room, role: "peer", stun: (@stun ? "1" : nil)) if @room
  end
end
