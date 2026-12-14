class MusicianController < ApplicationController
  include LiveFrameResync

  # Public follower view — no sign-in. Gated solely by the musician token.
  skip_before_action :set_current_user, raise: false
  layout "follower"

  # Per-run link (/m/:token): only valid while that live session is active.
  def show
    @session = LiveSession.active.find_by!(musician_token: params[:token])
    @frame_path = musician_frame_path(params[:token], chart_params)
    load_chart(@session.service_set)
  rescue ActiveRecord::RecordNotFound
    not_found
  end

  # Permanent per-service link (/m/s/:token), e.g. from the band email. While the service is live
  # it follows the operator exactly like the per-run link; otherwise it shows the same chart
  # without a live position, so musicians can rehearse from it during the week.
  def service
    service_set = ServiceSet.find_by!(musician_token: params[:token])
    @session = service_set.active_live_session
    @frame_path = service_musician_frame_path(params[:token], chart_params)
    load_chart(service_set)
    render :show
  rescue ActiveRecord::RecordNotFound
    not_found
  end

  def frame
    render_musician_frame(LiveSession.active.find_by(musician_token: params[:token]))
  end

  def service_frame
    render_musician_frame(ServiceSet.find_by(musician_token: params[:token])&.active_live_session)
  end

  private

  # The musician's key and capo, so a resync renders the frame the way this page shows it.
  def chart_params = request.query_parameters.slice("key", "semitones", "capo")

  def render_musician_frame(session)
    render_live_frame(session, "live/musician_frame",
                      target_key: params[:key], semitones: params[:semitones].to_i, capo: params[:capo].presence)
  end

  def load_chart(service_set)
    @service_set = service_set
    # The follower's chosen key/capo come from the request (persisted client-side in localStorage);
    # each musician renders independently server-side (§6.3).
    @target_key = params[:key]
    @semitones = params[:semitones].to_i
    @capo = params[:capo].presence

    # The WHOLE set in order, transposed to this musician's key — the scrollable chart. Includes
    # chords-only intros/instrumentals (a player needs them) even though the projector skips them.
    @set_rows = Corobook::MusicianSetView.new(
      service_set, target_key: @target_key, semitones: @semitones, capo: @capo
    ).rows
  end

  def not_found
    render file: Rails.public_path.join("404.html"), status: :not_found, layout: false
  end
end
