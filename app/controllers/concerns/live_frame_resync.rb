# The current live frame as a Turbo Stream, for a follower that may have missed broadcasts while
# its connection was down. It sends the version it shows (?v=); an unchanged frame is a 204. A
# token that no longer finds an active session means the service ended (ending revokes tokens).
module LiveFrameResync
  private

  def render_live_frame(session, partial, **locals)
    if session.nil?
      render turbo_stream: turbo_stream.replace("live-frame", partial: "live/ended_frame")
    elsif params[:v].present? && params[:v].to_i == session.position_version
      head :no_content
    else
      render turbo_stream: turbo_stream.replace("live-frame", partial: partial, locals: { session: session, **locals })
    end
  end
end
