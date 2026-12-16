Rails.application.routes.draw do
  # Define your application routes per the DSL in https://guides.rubyonrails.org/routing.html

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check

  # Caddy on-demand TLS approval (see TlsChecksController).
  get "internal/tls-check" => "tls_checks#show", as: :tls_check

  root "home#show"

  # Token-authenticated JSON API for importing content (see docs/import_api.md).
  namespace :api do
    namespace :v1 do
      resources :songs, only: %i[index show create update]
      resources :text_slides, only: %i[index show create update]
    end
  end

  get  "login"  => "sessions#new",     as: :login
  post "login"  => "sessions#create"
  delete "logout" => "sessions#destroy", as: :logout

  # Public self-serve signup: creates a new church + its first admin user.
  get  "signup" => "registrations#new",    as: :signup
  post "signup" => "registrations#create"
  # Email confirmation gate for self-serve signups.
  get  "signup/check-email" => "registrations#check_email", as: :signup_check_email
  get  "confirm/:token"     => "email_confirmations#show",   as: :email_confirmation
  post "confirm/resend"     => "email_confirmations#resend", as: :resend_confirmation

  resources :songs
  resources :text_slides do
    post "preview", on: :collection
    # Import a deck exported as PDF (Google Slides, PowerPoint, Keynote) as an image slide.
    get  "import", on: :collection, action: :import_form
    post "import", on: :collection, action: :import
    # Archived slides: hidden from the library and the set builder, listed only here.
    get "archived", on: :collection
    member do
      patch :archive
      patch :unarchive
    end
  end

  # Throwaway spike: does a direct WebRTC link between two devices survive the internet dropping?
  get "spike/webrtc" => "webrtc_spikes#show", as: :webrtc_spike

  get   "operator/:id"         => "operator#show",    as: :operator
  patch "operator/:id/advance" => "operator#advance", as: :operator_advance
  patch "operator/:id/back"    => "operator#back",    as: :operator_back
  patch "operator/:id/goto"    => "operator#goto",    as: :operator_goto
  patch "operator/:id/blank"   => "operator#blank",   as: :operator_blank
  patch "operator/:id/font"    => "operator#font",    as: :operator_font
  patch "operator/:id/whiteboard/stop" => "operator#stop_whiteboard", as: :operator_whiteboard_stop
  delete "operator/:id"        => "operator#end_session", as: :operator_end

  get   "p/:token"         => "projector#show",    as: :projector
  patch "p/:token/advance" => "projector#advance", as: :projector_advance
  patch "p/:token/back"    => "projector#back",    as: :projector_back
  # The current frame as a Turbo Stream: followers re-fetch it to catch up after a dropped connection.
  get   "p/:token/frame"   => "projector#frame",   as: :projector_frame
  # Speaker view (the pastor's tablet): Next/Back, whiteboard and drawing on the slide.
  # Token-gated like the projector; the drawing itself goes over WhiteboardChannel.
  get   "s/:token"         => "speaker#show",      as: :speaker
  patch "s/:token/advance" => "speaker#advance",   as: :speaker_advance
  patch "s/:token/back"    => "speaker#back",      as: :speaker_back
  get   "s/:token/frame"   => "speaker#frame",     as: :speaker_frame
  get "m/:token" => "musician#show",  as: :musician
  get "m/:token/frame" => "musician#frame", as: :musician_frame
  # Permanent per-service musician link (emailed to the band): follows live when the service is live.
  get "m/s/:token" => "musician#service", as: :service_musician
  get "m/s/:token/frame" => "musician#service_frame", as: :service_musician_frame

  get "reports/usage" => "reports#usage", as: :usage_report

  # Team management (admin): members + pending invitations.
  resource  :team, only: [ :show ], controller: "team"
  # Church settings (admin): a small settings area with sub-pages (General, Projection).
  resource  :settings, only: [ :show, :update ], controller: "settings" do
    get :projection
  end
  resources :members, only: [ :update, :destroy ] do
    member { patch :band }
  end
  resources :invitations, only: [ :create, :destroy ] do
    member { post :resend }
  end

  # Public invitation accept flow — tenancy is resolved by the token, no session required.
  get  "invitations/:token/accept" => "invitation_acceptances#show",   as: :accept_invitation
  post "invitations/:token/accept" => "invitation_acceptances#create"

  resources :service_sets, path: "sets", as: :service_sets do
    member do
      get "preview"
      get "print"
      get "print_order"
      post "items", to: "service_sets#add_item", as: :add_item
      patch "reorder"
      delete "items/:item_id", to: "service_sets#remove_item", as: :remove_item
      patch "items/:item_id/fill", to: "service_sets#fill_item", as: :fill_item
      patch "default", to: "service_sets#toggle_default", as: :toggle_default
      post "launch", to: "live_sessions#create", as: :launch
      post "send_to_band"
      get "library", to: "service_sets#library", as: :library
    end
  end

  # Keeps a saved copy of the musician chart for when the church loses internet (app/views/pwa).
  get "service-worker" => "rails/pwa#service_worker", as: :pwa_service_worker, defaults: { format: :js }

  # Defines the root path route ("/")
  # root "posts#index"
end
